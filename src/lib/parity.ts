import { cgFetch, ApiError, dataMode } from "./coingecko";
import { gtFetch } from "./geckoterminal";
import { mapLimit } from "./cache";
import { STOCKS, STOCK_BY_SYMBOL, ISSUERS, dexName } from "./stocks";
import { executionScore, premium, pickBestVenue, THIN_RESERVE_USD } from "./score";
import { computeOvernightDrift, isUsMarketOpen, nextMarketEventLabel } from "./marketHours";
import { computeInsights, type MarketInsights } from "./insights";
import type {
  IssuerLeagueRow,
  IssuerToken,
  PremiumPoint,
  StockConfig,
  StockDetail,
  StockSummary,
  Venue,
  WalletHolding,
  WalletResult,
} from "./types";
import { getSolBalance, getTokenAccounts, isValidSolanaAddress } from "./solana";

const TTL_PRICES = 60_000;
const TTL_POOLS = 120_000;
const TTL_LISTS = 10 * 60_000;
const TTL_ISSUERS = 15 * 60_000;

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/* ------------------------------------------------------------------ */
/* CoinGecko shapes (defensive parsing)                                */
/* ------------------------------------------------------------------ */

interface RwaMarket {
  id: string;
  symbol: string;
  name: string;
  asset_type?: string;
  image?: string;
  tokenized_market_data?: {
    current_price?: number;
    market_cap?: number;
    total_volume?: number;
    price_change_percentage_24h?: number;
    last_updated?: string;
  };
}

interface CoinMarket {
  id: string;
  symbol: string;
  name: string;
  current_price?: number;
  market_cap?: number;
  total_volume?: number;
  price_change_percentage_24h?: number;
  image?: string;
}

interface IssuerDetail {
  id: string;
  name: string;
  market_cap?: number;
  market_cap_change_24h?: number;
  volume_24h?: number;
  image?: { large?: string };
  tokens?: Array<{ id: string; symbol: string; name: string; platforms?: Record<string, string> }>;
}

interface GtPool {
  id: string;
  attributes: {
    name?: string;
    address?: string;
    base_token_price_usd?: string;
    quote_token_price_usd?: string;
    reserve_in_usd?: string;
    volume_usd?: Record<string, string>;
    transactions?: Record<string, { buys?: number; sells?: number; buyers?: number; sellers?: number }>;
    price_change_percentage?: Record<string, string>;
    pool_created_at?: string;
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

interface GtPoolsResponse {
  data: GtPool[];
}

interface GtTokenPriceResponse {
  data?: { attributes?: { token_prices?: Record<string, string> } };
}

interface GtOhlcvResponse {
  data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
}

/* ------------------------------------------------------------------ */
/* Issuer mint discovery                                               */
/* ------------------------------------------------------------------ */

export interface DiscoveredIssuer {
  issuerId: string;
  issuerName: string;
  symbol: string;
  coinId: string | null;
  mint: string;
}

async function discoverIssuerMints(issuerId: string, issuerName: string): Promise<Map<string, DiscoveredIssuer>> {
  const map = new Map<string, DiscoveredIssuer>();
  try {
    const { data } = await cgFetch<IssuerDetail>(`/rwas/issuers/${issuerId}`, TTL_ISSUERS);
    for (const t of data.tokens ?? []) {
      const mint = t.platforms?.solana;
      if (!mint) continue;
      map.set(t.symbol.toUpperCase(), {
        issuerId,
        issuerName,
        symbol: t.symbol.toUpperCase(),
        coinId: t.id,
        mint,
      });
    }
  } catch {
    // Fall back to static spike-verified mints below.
  }
  return map;
}

async function issuerTokensForStock(stock: StockConfig): Promise<DiscoveredIssuer[]> {
  const [xMap, bMap, oMap] = await Promise.all([
    discoverIssuerMints(ISSUERS.xstocks.id, ISSUERS.xstocks.name),
    discoverIssuerMints(ISSUERS.backpack.id, ISSUERS.backpack.name),
    discoverIssuerMints(ISSUERS.ondo.id, ISSUERS.ondo.name),
  ]);

  const out: DiscoveredIssuer[] = [];
  const x = xMap.get(stock.xstockSymbol.toUpperCase());
  out.push(
    x
      ? { ...x, symbol: stock.xstockSymbol }
      : {
          issuerId: ISSUERS.xstocks.id,
          issuerName: ISSUERS.xstocks.name,
          symbol: stock.xstockSymbol,
          coinId: stock.xstockCoinId,
          mint: stock.xstockMint,
        },
  );

  const b = bMap.get(stock.backpackSymbol.toUpperCase());
  if (b) out.push({ ...b, symbol: stock.backpackSymbol });
  else if (stock.backpackMintFallback) {
    out.push({
      issuerId: ISSUERS.backpack.id,
      issuerName: ISSUERS.backpack.name,
      symbol: stock.backpackSymbol,
      coinId: null,
      mint: stock.backpackMintFallback,
    });
  }

  // Ondo tokenized stocks use an "on" suffix (NVDAon). Their Solana pools are
  // thin today — Parity shows them honestly rather than omitting an issuer.
  const ondoSymbol = `${stock.symbol}on`;
  const o = oMap.get(ondoSymbol.toUpperCase());
  if (o) out.push({ ...o, symbol: ondoSymbol });
  return out;
}

/* ------------------------------------------------------------------ */
/* Prices                                                              */
/* ------------------------------------------------------------------ */

async function tokenPrices(mints: string[]): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  if (mints.length === 0) return prices;
  try {
    const { data } = await gtFetch<GtTokenPriceResponse>(
      `/simple/networks/solana/token_price/${mints.join(",")}`,
      TTL_PRICES,
    );
    const tp = data.data?.attributes?.token_prices ?? {};
    for (const [mint, v] of Object.entries(tp)) {
      const n = num(v);
      if (n != null) prices.set(mint, n);
    }
  } catch {
    // Prices can also be derived from pool data; callers handle missing prices.
  }
  return prices;
}

/* ------------------------------------------------------------------ */
/* Venues                                                              */
/* ------------------------------------------------------------------ */

function stripNetwork(id: string | undefined): string {
  return (id ?? "").replace(/^solana_/, "");
}

/**
 * Issuer price with a dust-pool guard: a price from a thin pool that deviates
 * wildly from the aggregate (stale/manipulated ratio, e.g. Ondo dust pools)
 * is not a reliable issuer price — report null instead of a fake premium.
 */
function reliableIssuerPrice(
  deepest: Venue | undefined,
  fallbackPrice: number | null,
  aggregatePrice: number | null,
): number | null {
  // A deep pool's price is a real market price — trust it (any deviation is
  // genuine premium information).
  if (deepest && deepest.reserveUsd >= THIN_RESERVE_USD && deepest.priceUsd != null) {
    return deepest.priceUsd;
  }
  // Thin or missing pools: only trust a fallback price that corroborates the
  // aggregate. Without an aggregate reference, a thin-pool quote (e.g. Ondo
  // dust at $226 vs a $154 market) must never surface as the issuer price.
  if (
    fallbackPrice != null &&
    aggregatePrice != null &&
    aggregatePrice > 0 &&
    Math.abs(fallbackPrice / aggregatePrice - 1) <= 0.05
  ) {
    return fallbackPrice;
  }
  return null;
}

async function venuesForMint(
  issuer: DiscoveredIssuer,
  aggregatePrice: number | null,
  counterSymbols: Map<string, string>,
): Promise<Venue[]> {
  let data: GtPoolsResponse;
  try {
    ({ data } = await gtFetch<GtPoolsResponse>(`/networks/solana/tokens/${issuer.mint}/pools?page=1`, TTL_POOLS));
  } catch (primaryErr) {
    // Rate-limited per-mint scan: fall back to pool search for this issuer
    // symbol (different endpoint, often still available) and keep only
    // pools that actually contain this mint.
    try {
      const search = await gtFetch<GtPoolsResponse>(
        `/search/pools?query=${encodeURIComponent(issuer.symbol)}&network=solana`,
        TTL_POOLS,
      );
      const venues: Venue[] = [];
      for (const pool of search.data.data ?? []) {
        const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
        const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
        if (baseMint !== issuer.mint && quoteMint !== issuer.mint) continue;
        const venue = venueFromPool(pool, issuer, aggregatePrice, counterSymbols);
        if (venue && !venues.some((v) => v.poolAddress === venue.poolAddress)) venues.push(venue);
      }
      if (venues.length > 0) return venues;
    } catch {
      /* fall through to primary error */
    }
    throw primaryErr;
  }
  const venues: Venue[] = [];
  for (const pool of data.data ?? []) {
    const a = pool.attributes;
    const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
    const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
    let price: number | null = null;
    let counterMint: string | null = null;
    if (baseMint === issuer.mint) {
      price = num(a.base_token_price_usd);
      counterMint = quoteMint;
    } else if (quoteMint === issuer.mint) {
      price = num(a.quote_token_price_usd);
      counterMint = baseMint;
    } else {
      continue;
    }
    const reserve = num(a.reserve_in_usd) ?? 0;
    const vol24 = num(a.volume_usd?.h24) ?? 0;
    const tx = a.transactions?.h24;
    const tx24 = (tx?.buys ?? 0) + (tx?.sells ?? 0);
    const prem = premium(price, aggregatePrice);
    const dexId = pool.relationships?.dex?.data?.id ?? "unknown";
    venues.push({
      poolAddress: stripNetwork(pool.id) || a.address || "",
      poolName: a.name ?? `${issuer.symbol} pool`,
      dexId,
      dexName: dexName(dexId),
      issuerSymbol: issuer.symbol,
      issuerName: issuer.issuerName,
      mint: issuer.mint,
      counterSymbol: counterMint ? (counterSymbols.get(counterMint) ?? null) : null,
      priceUsd: price,
      premiumVsAggregate: prem,
      reserveUsd: reserve,
      volume24hUsd: vol24,
      volume1hUsd: num(a.volume_usd?.h1) ?? 0,
      tx24h: tx24,
      buyers24h: tx?.buyers ?? 0,
      sellers24h: tx?.sellers ?? 0,
      priceChange24hPct: num(a.price_change_percentage?.h24),
      poolCreatedAt: a.pool_created_at ?? null,
      score: executionScore({ reserveUsd: reserve, volume24hUsd: vol24, tx24h: tx24, premiumVsAggregate: prem }),
      thin: reserve < THIN_RESERVE_USD,
    });
  }
  return venues;
}

const WELL_KNOWN_COUNTERS = new Map<string, string>([
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC"],
  ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT"],
  ["So11111111111111111111111111111111111111112", "SOL"],
]);

/* ------------------------------------------------------------------ */
/* Stock summary / detail                                              */
/* ------------------------------------------------------------------ */

// Last successfully fetched aggregate markets. If CoinGecko rate-limits a
// refresh, serving the last real aggregate (its own last_updated timestamp
// stays visible in the UI) beats blanking every premium on the page.
let lastKnownRwaMarkets: Map<string, RwaMarket> | null = null;

async function rwaMarkets(): Promise<Map<string, RwaMarket>> {
  const ids = STOCKS.map((s) => s.rwaId).join(",");
  try {
    const { data } = await cgFetch<RwaMarket[]>(`/rwas/markets?vs_currency=usd&ids=${ids}`, TTL_PRICES);
    const map = new Map((Array.isArray(data) ? data : []).map((m) => [m.id, m]));
    if (map.size > 0) lastKnownRwaMarkets = map;
    return map.size > 0 ? map : (lastKnownRwaMarkets ?? map);
  } catch (err) {
    if (lastKnownRwaMarkets) return lastKnownRwaMarkets;
    throw err;
  }
}

async function xstockMarkets(): Promise<Map<string, CoinMarket>> {
  const { data } = await cgFetch<CoinMarket[]>(
    "/coins/markets?vs_currency=usd&category=xstocks-ecosystem&per_page=250&page=1&price_change_percentage=24h",
    TTL_PRICES,
  );
  return new Map((Array.isArray(data) ? data : []).map((m) => [m.id, m]));
}

async function buildSummary(
  stock: StockConfig,
  rwa: RwaMarket | undefined,
  xstockCoin: CoinMarket | undefined,
  includeVenues: boolean,
): Promise<{ summary: StockSummary; venues: Venue[] }> {
  const errors: string[] = [];
  const aggregatePrice = num(rwa?.tokenized_market_data?.current_price);
  if (!rwa) errors.push("Aggregate RWA price unavailable from CoinGecko right now.");

  const discovered = await issuerTokensForStock(stock);
  const counterSymbols = new Map(WELL_KNOWN_COUNTERS);
  for (const s of STOCKS) counterSymbols.set(s.xstockMint, s.xstockSymbol);

  const venueLists = await mapLimit(discovered, 2, async (issuer) => {
    try {
      return await venuesForMint(issuer, aggregatePrice, counterSymbols);
    } catch (err) {
      errors.push(`Solana pools for ${issuer.symbol} unavailable (${err instanceof ApiError ? err.status : "network"}).`);
      return [] as Venue[];
    }
  });

  const byPool = new Map<string, Venue>();
  for (const list of venueLists) {
    for (const v of list ?? []) {
      const existing = byPool.get(v.poolAddress);
      // Cross-issuer pools appear under both mints; keep the higher-reserve view once.
      if (!existing || v.reserveUsd > existing.reserveUsd) byPool.set(v.poolAddress, v);
    }
  }
  const venues = [...byPool.values()].sort((a, b) => b.score.total - a.score.total);

  const prices = await tokenPrices(discovered.map((d) => d.mint));

  const issuers: IssuerToken[] = discovered.map((d) => {
    const own = venues.filter((v) => v.mint === d.mint);
    const deepest = [...own].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
    const price = reliableIssuerPrice(deepest, prices.get(d.mint) ?? null, aggregatePrice);
    const isXstock = d.issuerId === ISSUERS.xstocks.id;
    return {
      issuerId: d.issuerId,
      issuerName: d.issuerName,
      symbol: d.symbol,
      coinId: d.coinId,
      mint: d.mint,
      priceUsd: price,
      marketCapUsd: isXstock ? num(xstockCoin?.market_cap) : null,
      volume24hUsd: isXstock ? num(xstockCoin?.total_volume) : own.reduce((s, v) => s + v.volume24hUsd, 0) || null,
      premiumVsAggregate: premium(price, aggregatePrice),
      totalReserveUsd: own.reduce((s, v) => s + v.reserveUsd, 0) || null,
      poolCount: own.length,
      mintVerifiedViaCoinGecko: null,
    };
  });

  const summary: StockSummary = {
    symbol: stock.symbol,
    name: rwa?.name ?? stock.name,
    rwaId: stock.rwaId,
    assetType: rwa?.asset_type ?? stock.assetType,
    image: typeof rwa?.image === "string" ? rwa.image : (xstockCoin?.image ?? null),
    aggregatePriceUsd: aggregatePrice,
    aggregateMarketCapUsd: num(rwa?.tokenized_market_data?.market_cap),
    aggregateVolume24hUsd: num(rwa?.tokenized_market_data?.total_volume),
    aggregateChange24hPct: num(rwa?.tokenized_market_data?.price_change_percentage_24h),
    aggregateUpdatedAt: rwa?.tokenized_market_data?.last_updated ?? null,
    issuers,
    bestVenue: pickBestVenue(venues),
    venueCount: venues.length,
    totalSolanaDepthUsd: venues.reduce((s, v) => s + v.reserveUsd, 0),
    totalSolanaVolume24hUsd: venues.reduce((s, v) => s + v.volume24hUsd, 0),
    errors,
  };
  return { summary, venues: includeVenues ? venues : venues };
}

/* ------------------------------------------------------------------ */
/* Overview (batch endpoints — kind to public rate limits)             */
/* ------------------------------------------------------------------ */

interface GtTokenMulti {
  id: string;
  attributes: {
    address?: string;
    price_usd?: string;
    fdv_usd?: string;
    total_reserve_in_usd?: string;
    volume_usd?: Record<string, string>;
    market_cap_usd?: string;
  };
  relationships?: { top_pools?: { data?: Array<{ id?: string }> } };
}

function venueFromPool(
  pool: GtPool,
  issuer: DiscoveredIssuer,
  aggregatePrice: number | null,
  counterSymbols: Map<string, string>,
): Venue | null {
  const a = pool.attributes;
  const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
  const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
  let price: number | null = null;
  let counterMint: string | null = null;
  if (baseMint === issuer.mint) {
    price = num(a.base_token_price_usd);
    counterMint = quoteMint;
  } else if (quoteMint === issuer.mint) {
    price = num(a.quote_token_price_usd);
    counterMint = baseMint;
  } else {
    return null;
  }
  const reserve = num(a.reserve_in_usd) ?? 0;
  const vol24 = num(a.volume_usd?.h24) ?? 0;
  const tx = a.transactions?.h24;
  const tx24 = (tx?.buys ?? 0) + (tx?.sells ?? 0);
  const prem = premium(price, aggregatePrice);
  const dexId = pool.relationships?.dex?.data?.id ?? "unknown";
  return {
    poolAddress: stripNetwork(pool.id) || a.address || "",
    poolName: a.name ?? `${issuer.symbol} pool`,
    dexId,
    dexName: dexName(dexId),
    issuerSymbol: issuer.symbol,
    issuerName: issuer.issuerName,
    mint: issuer.mint,
    counterSymbol: counterMint ? (counterSymbols.get(counterMint) ?? null) : null,
    priceUsd: price,
    premiumVsAggregate: prem,
    reserveUsd: reserve,
    volume24hUsd: vol24,
    volume1hUsd: num(a.volume_usd?.h1) ?? 0,
    tx24h: tx24,
    buyers24h: tx?.buyers ?? 0,
    sellers24h: tx?.sellers ?? 0,
    priceChange24hPct: num(a.price_change_percentage?.h24),
    poolCreatedAt: a.pool_created_at ?? null,
    score: executionScore({ reserveUsd: reserve, volume24hUsd: vol24, tx24h: tx24, premiumVsAggregate: prem }),
    thin: reserve < THIN_RESERVE_USD,
  };
}

// Overview memo: the grid aggregates ~20 upstream calls, so serve the last
// computed overview for 60s (its generatedAt timestamp stays honest) and
// fall back to it if a refresh fails outright.
let overviewMemo: {
  at: number;
  value: { stocks: StockSummary[]; insights: MarketInsights; generatedAt: string; dataMode: string; errors: string[] };
} | null = null;

export async function getStocksOverview(): Promise<{
  stocks: StockSummary[];
  insights: MarketInsights;
  generatedAt: string;
  dataMode: string;
  errors: string[];
}> {
  if (overviewMemo && Date.now() - overviewMemo.at < 60_000) return overviewMemo.value;
  const errors: string[] = [];
  let rwaMap = new Map<string, RwaMarket>();
  let xMap = new Map<string, CoinMarket>();
  try {
    rwaMap = await rwaMarkets();
  } catch (err) {
    errors.push(`CoinGecko RWA markets unavailable (${err instanceof ApiError ? err.status : "network"}).`);
  }
  try {
    xMap = await xstockMarkets();
  } catch (err) {
    errors.push(`CoinGecko xStocks markets unavailable (${err instanceof ApiError ? err.status : "network"}).`);
  }
  try {
    await cgFetch("/rwas/list", TTL_LISTS);
  } catch {
    /* non-fatal */
  }

  // Discover issuer mints for every stock (2 cached CoinGecko calls total).
  const discoveredByStock = new Map<string, DiscoveredIssuer[]>();
  const mintToStock = new Map<string, { stock: StockConfig; issuer: DiscoveredIssuer }>();
  for (const stock of STOCKS) {
    const issuers = await issuerTokensForStock(stock);
    discoveredByStock.set(stock.symbol, issuers);
    for (const issuer of issuers) mintToStock.set(issuer.mint, { stock, issuer });
  }
  const allMints = [...mintToStock.keys()];

  // Batch calls for token prices / reserves / top pools (GT caps multi at 30).
  const tokenInfo = new Map<string, GtTokenMulti>();
  const topPoolAddrs: string[] = [];
  for (let i = 0; i < allMints.length; i += 25) {
    const batch = allMints.slice(i, i + 25);
    try {
      const { data } = await gtFetch<{ data: GtTokenMulti[] }>(
        `/networks/solana/tokens/multi/${batch.join(",")}`,
        TTL_POOLS,
      );
      for (const t of data.data ?? []) {
        const mint = t.attributes.address ?? stripNetwork(t.id);
        tokenInfo.set(mint, t);
        for (const p of (t.relationships?.top_pools?.data ?? []).slice(0, 5)) {
          const addr = stripNetwork(p.id);
          if (addr) topPoolAddrs.push(addr);
        }
      }
    } catch (err) {
      errors.push(`A Solana token batch was unavailable (${err instanceof ApiError ? err.status : "network"}).`);
    }
  }

  // Venue scoring, two layers:
  // 1) Batch top-pools from tokens/multi (few calls, always available).
  // 2) Per-stock pool search enrichment when the batch view looks incomplete
  //    (few venues or a weak best score) — search surfaces high-turnover
  //    venues a top-3 batch can miss. Enrichment failure degrades gracefully
  //    to the batch result instead of an empty card.
  // The stock detail page runs the exhaustive per-mint scan.
  const venuesByStock = new Map<string, Venue[]>();
  const counterSymbols = new Map(WELL_KNOWN_COUNTERS);
  for (const [mint, { issuer }] of mintToStock) counterSymbols.set(mint, issuer.symbol);

  const uniqueTopPools = [...new Set(topPoolAddrs)];
  for (let i = 0; i < uniqueTopPools.length; i += 30) {
    const batch = uniqueTopPools.slice(i, i + 30);
    try {
      const { data } = await gtFetch<GtPoolsResponse>(`/networks/solana/pools/multi/${batch.join(",")}`, TTL_POOLS);
      for (const pool of data.data ?? []) {
        const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
        const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
        const owner = mintToStock.get(baseMint) ?? mintToStock.get(quoteMint);
        if (!owner) continue;
        const venue = venueFromPool(pool, owner.issuer, num(rwaMap.get(owner.stock.rwaId)?.tokenized_market_data?.current_price), counterSymbols);
        if (!venue) continue;
        const list = venuesByStock.get(owner.stock.symbol) ?? [];
        if (!list.some((v) => v.poolAddress === venue.poolAddress)) list.push(venue);
        venuesByStock.set(owner.stock.symbol, list);
      }
    } catch (err) {
      errors.push(`A Solana pool batch was unavailable (${err instanceof ApiError ? err.status : "network"}).`);
    }
  }

  await mapLimit(STOCKS, 3, async (stock) => {
    const list = venuesByStock.get(stock.symbol) ?? [];
    const best = pickBestVenue(list);
    const needsEnrichment = list.length < 8 || !best || best.score.total < 85;
    if (!needsEnrichment) return;
    const aggregate = num(rwaMap.get(stock.rwaId)?.tokenized_market_data?.current_price);
    const mergePools = (pools: GtPoolsResponse["data"]) => {
      for (const pool of pools ?? []) {
        const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
        const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
        const owner = mintToStock.get(baseMint) ?? mintToStock.get(quoteMint);
        if (!owner || owner.stock.symbol !== stock.symbol) continue;
        const venue = venueFromPool(pool, owner.issuer, aggregate, counterSymbols);
        if (!venue) continue;
        if (!list.some((v) => v.poolAddress === venue.poolAddress)) list.push(venue);
      }
    };
    try {
      // The plain symbol surfaces Backpack/Ondo pools; the xStock symbol
      // surfaces xStocks pools (search relevance is per-token-name). Run the
      // second query only when xStocks coverage still looks thin.
      const first = await gtFetch<GtPoolsResponse>(
        `/search/pools?query=${encodeURIComponent(stock.symbol)}&network=solana`,
        TTL_POOLS,
      );
      mergePools(first.data.data);
      const xstockVenues = list.filter((v) => v.issuerSymbol === stock.xstockSymbol).length;
      if (xstockVenues < 3) {
        if (dataMode() === "public") await new Promise((r) => setTimeout(r, 400));
        const second = await gtFetch<GtPoolsResponse>(
          `/search/pools?query=${encodeURIComponent(stock.xstockSymbol)}&network=solana`,
          TTL_POOLS,
        );
        mergePools(second.data.data);
      }
      venuesByStock.set(stock.symbol, list);
    } catch {
      // Batch venues remain — enrichment is best-effort under public rate limits.
      if (list.length === 0) errors.push(`Solana venues for ${stock.symbol} temporarily unavailable — open the stock page for the full live scan.`);
    }
  });

  // Second pass: stocks still thin after parallel enrichment (usually a 429
  // burst) get one paced sequential retry so the grid never ships a
  // batch-only card when a search would have found the real best venue.
  for (const stock of STOCKS) {
    const list = venuesByStock.get(stock.symbol) ?? [];
    if (list.length >= 8) continue;
    const aggregate = num(rwaMap.get(stock.rwaId)?.tokenized_market_data?.current_price);
    if (dataMode() === "public") await new Promise((r) => setTimeout(r, 1500));
    try {
      for (const query of [stock.symbol, stock.xstockSymbol]) {
        const { data } = await gtFetch<GtPoolsResponse>(
          `/search/pools?query=${encodeURIComponent(query)}&network=solana`,
          TTL_POOLS,
        );
        for (const pool of data.data ?? []) {
          const baseMint = stripNetwork(pool.relationships?.base_token?.data?.id);
          const quoteMint = stripNetwork(pool.relationships?.quote_token?.data?.id);
          const owner = mintToStock.get(baseMint) ?? mintToStock.get(quoteMint);
          if (!owner || owner.stock.symbol !== stock.symbol) continue;
          const venue = venueFromPool(pool, owner.issuer, aggregate, counterSymbols);
          if (!venue) continue;
          if (!list.some((v) => v.poolAddress === venue.poolAddress)) list.push(venue);
        }
        if (list.length >= 8) break;
        if (dataMode() === "public") await new Promise((r) => setTimeout(r, 1000));
      }
      venuesByStock.set(stock.symbol, list);
    } catch {
      /* keep batch venues; detail page runs the exhaustive scan */
    }
  }

  const stocks: StockSummary[] = STOCKS.map((stock) => {
    const rwa = rwaMap.get(stock.rwaId);
    const aggregatePrice = num(rwa?.tokenized_market_data?.current_price);
    const venues = (venuesByStock.get(stock.symbol) ?? []).sort((a, b) => b.score.total - a.score.total);
    const discovered = discoveredByStock.get(stock.symbol) ?? [];
    const stockErrors: string[] = [];
    if (!rwa) stockErrors.push("Aggregate RWA price unavailable from CoinGecko right now.");
    if (venues.length === 0) stockErrors.push("Solana venues temporarily unavailable — open the stock page for the full live scan.");

    const issuers: IssuerToken[] = discovered.map((d) => {
      const info = tokenInfo.get(d.mint);
      const own = venues.filter((v) => v.mint === d.mint);
      const deepest = [...own].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
      const price = reliableIssuerPrice(deepest, num(info?.attributes.price_usd), aggregatePrice);
      const isXstock = d.issuerId === ISSUERS.xstocks.id;
      return {
        issuerId: d.issuerId,
        issuerName: d.issuerName,
        symbol: d.symbol,
        coinId: d.coinId,
        mint: d.mint,
        priceUsd: price ?? null,
        marketCapUsd: num(info?.attributes.market_cap_usd) ?? (isXstock ? num(xMap.get(stock.xstockCoinId)?.market_cap) : null),
        volume24hUsd: num(info?.attributes.volume_usd?.h24) ?? (isXstock ? num(xMap.get(stock.xstockCoinId)?.total_volume) : null),
        premiumVsAggregate: premium(price ?? own[0]?.priceUsd ?? null, aggregatePrice),
        totalReserveUsd: num(info?.attributes.total_reserve_in_usd),
        poolCount: own.length,
        mintVerifiedViaCoinGecko: null,
      };
    });

    // Depth: sum of per-token total reserves, minus cross-issuer pools counted twice.
    const tokenDepth = issuers.reduce((s, i) => s + (i.totalReserveUsd ?? 0), 0);
    const crossDepth = venues
      .filter((v) => {
        const counterMint = [...mintToStock.entries()].find(([, x]) => x.issuer.symbol === v.counterSymbol)?.[0];
        return counterMint != null && mintToStock.get(counterMint)?.stock.symbol === stock.symbol && counterMint !== v.mint;
      })
      .reduce((s, v) => s + v.reserveUsd, 0);
    const fetchedDepth = venues.reduce((s, v) => s + v.reserveUsd, 0);
    const depth = Math.max(fetchedDepth, tokenDepth - crossDepth);

    return {
      symbol: stock.symbol,
      name: rwa?.name ?? stock.name,
      rwaId: stock.rwaId,
      assetType: rwa?.asset_type ?? stock.assetType,
      image: typeof rwa?.image === "string" ? rwa.image : (xMap.get(stock.xstockCoinId)?.image ?? null),
      aggregatePriceUsd: aggregatePrice,
      aggregateMarketCapUsd: num(rwa?.tokenized_market_data?.market_cap),
      aggregateVolume24hUsd: num(rwa?.tokenized_market_data?.total_volume),
      aggregateChange24hPct: num(rwa?.tokenized_market_data?.price_change_percentage_24h),
      aggregateUpdatedAt: rwa?.tokenized_market_data?.last_updated ?? null,
      issuers,
      bestVenue: pickBestVenue(venues),
      venueCount: venues.length,
      totalSolanaDepthUsd: depth,
      totalSolanaVolume24hUsd: venues.reduce((s, v) => s + v.volume24hUsd, 0),
      errors: stockErrors,
    };
  });
  stocks.sort((a, b) => (b.aggregateMarketCapUsd ?? 0) - (a.aggregateMarketCapUsd ?? 0));
  // Insights come from the same per-stock venue sets the grid renders.
  const insights = computeInsights(
    STOCKS.map((stock) => ({
      symbol: stock.symbol,
      name: rwaMap.get(stock.rwaId)?.name ?? stock.name,
      venues: venuesByStock.get(stock.symbol) ?? [],
    })),
  );
  const value = { stocks, insights, generatedAt: new Date().toISOString(), dataMode: dataMode(), errors };
  overviewMemo = { at: Date.now(), value };
  return value;
}

async function premiumSeriesFor(stock: StockConfig, best: Venue | null, aggregatePrice: number | null): Promise<{ points: PremiumPoint[]; note: string }> {
  if (!best) return { points: [], note: "No Solana venue with live pool data yet — premium history appears once a venue exists." };
  let ohlcv: Array<[number, number, number, number, number, number]> = [];
  try {
    const { data } = await gtFetch<GtOhlcvResponse>(
      `/networks/solana/pools/${best.poolAddress}/ohlcv/hour?aggregate=1&limit=72`,
      TTL_POOLS,
    );
    ohlcv = data.data?.attributes?.ohlcv_list ?? [];
  } catch {
    return { points: [], note: "Hourly pool history is temporarily unavailable from GeckoTerminal." };
  }

  // Reference series: CoinGecko aggregate history. Analyst keys unlock
  // /rwas/{id}/market_chart; in public mode the xStock coin chart is the
  // reference (3-day hourly merged with 1-day 5-minute for a fresh tail).
  let reference: Array<[number, number]> = [];
  let note = "Premium vs the current CoinGecko aggregate RWA price. Shading = US market hours (09:30–16:00 ET, Mon–Fri; holidays not modelled).";
  try {
    const { data } = await cgFetch<{ prices?: Array<[number, number]> }>(
      `/rwas/${stock.rwaId}/market_chart?vs_currency=usd&days=3`,
      TTL_POOLS,
    );
    reference = (data.prices ?? []).map(([ms, p]) => [Math.floor(ms / 1000), p]);
    if (reference.length > 0) {
      note = "Premium = best Solana venue hourly close vs the CoinGecko aggregate RWA price at that hour's close (Analyst market chart). Shading = US market hours (09:30–16:00 ET, Mon–Fri; holidays not modelled). Tokenized stocks trade 24/7 — watch the premium drift while Wall Street sleeps.";
    }
  } catch {
    /* public mode: RWA market chart is Analyst-only (401) — use the coin chart below */
  }
  if (reference.length === 0) {
    try {
      const [d3, d1] = await Promise.all([
        cgFetch<{ prices?: Array<[number, number]> }>(`/coins/${stock.xstockCoinId}/market_chart?vs_currency=usd&days=3`, TTL_POOLS).catch(() => null),
        cgFetch<{ prices?: Array<[number, number]> }>(`/coins/${stock.xstockCoinId}/market_chart?vs_currency=usd&days=1`, TTL_POOLS).catch(() => null),
      ]);
      const merged = new Map<number, number>();
      for (const src of [d3?.data.prices ?? [], d1?.data.prices ?? []]) {
        for (const [ms, p] of src) merged.set(Math.floor(ms / 1000), p);
      }
      reference = [...merged.entries()].sort((a, b) => a[0] - b[0]);
      if (reference.length > 0) {
        note = "Premium = best Solana venue hourly close vs the CoinGecko xStock price at that hour's close. Shading = US market hours (09:30–16:00 ET, Mon–Fri; holidays not modelled). Tokenized stocks trade 24/7 — watch the premium drift while Wall Street sleeps.";
      }
    } catch {
      /* fall back to current aggregate reference */
    }
  }

  function refAt(ts: number): number | null {
    if (reference.length === 0) return aggregatePrice;
    let bestRef: number | null = null;
    let bestDelta = Infinity;
    for (const [rts, p] of reference) {
      const d = Math.abs(rts - ts);
      if (d < bestDelta) {
        bestDelta = d;
        bestRef = p;
      }
    }
    return bestDelta <= 2700 ? bestRef : aggregatePrice;
  }

  const nowTs = Math.floor(Date.now() / 1000);
  const points = [...ohlcv]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, , , , close, vol]) => {
      // GT hourly candles are stamped at bucket start; the close is priced at
      // bucket end (or now for the live bucket), so align the reference there.
      const ref = refAt(Math.min(ts + 3600, nowTs));
      return {
        ts,
        poolClose: close,
        reference: ref,
        premium: premium(close, ref),
        marketOpen: isUsMarketOpen(new Date(ts * 1000)),
        volumeUsd: vol,
      };
    });
  return { points, note };
}

async function rwaTickers(stock: StockConfig): Promise<Pick<StockDetail, "tickersStatus" | "tickersNote" | "tickers">> {
  try {
    const { data } = await cgFetch<{ tickers?: Array<Record<string, unknown>> }>(`/rwas/${stock.rwaId}/tickers`, TTL_PRICES);
    const rows = (data.tickers ?? [])
      .map((t) => {
        const market = (t.market as Record<string, unknown> | undefined)?.name;
        const converted = t.converted_last as Record<string, unknown> | undefined;
        const convertedVol = t.converted_volume as Record<string, unknown> | undefined;
        return {
          market: typeof market === "string" ? market : "Unknown venue",
          base: typeof t.base === "string" ? t.base : "",
          target: typeof t.target === "string" ? t.target : "",
          lastUsd: num(converted?.usd ?? t.last),
          volumeUsd: num(convertedVol?.usd ?? t.volume),
          trustScore: typeof t.trust_score === "string" ? t.trust_score : null,
          tradeUrl: typeof t.trade_url === "string" ? t.trade_url : null,
        };
      })
      .sort((a, b) => (b.volumeUsd ?? 0) - (a.volumeUsd ?? 0))
      .slice(0, 12);
    return {
      tickersStatus: "ok",
      tickersNote: "Cross-venue tickers from CoinGecko Analyst (CEX + DEX). Solana execution ranking above uses live GeckoTerminal pool data.",
      tickers: rows,
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      return {
        tickersStatus: "analyst-required",
        tickersNote:
          "CoinGecko RWA tickers are Analyst-plan data. This server is running in public data mode, so cross-venue CEX tickers are hidden rather than faked — set COINGECKO_API_KEY to unlock them. Solana venue ranking below is fully live via GeckoTerminal.",
        tickers: [],
      };
    }
    return {
      tickersStatus: "unavailable",
      tickersNote: "CoinGecko RWA tickers are temporarily unavailable; Solana venue ranking below is unaffected.",
      tickers: [],
    };
  }
}

export async function getStockDetail(symbolRaw: string): Promise<StockDetail | null> {
  const stock = STOCK_BY_SYMBOL.get(symbolRaw.toUpperCase());
  if (!stock) return null;

  const [rwaMap, xMap] = await Promise.all([
    rwaMarkets().catch(() => new Map<string, RwaMarket>()),
    xstockMarkets().catch(() => new Map<string, CoinMarket>()),
  ]);
  const { summary, venues } = await buildSummary(stock, rwaMap.get(stock.rwaId), xMap.get(stock.xstockCoinId), true);

  // Verify the Solana mint through CoinGecko coin detail (detail_platforms).
  try {
    const { data } = await cgFetch<{ detail_platforms?: Record<string, { contract_address?: string }> }>(
      `/coins/${stock.xstockCoinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
      TTL_LISTS,
    );
    const cgMint = data.detail_platforms?.solana?.contract_address;
    for (const issuer of summary.issuers) {
      if (issuer.issuerId === ISSUERS.xstocks.id) issuer.mintVerifiedViaCoinGecko = cgMint ? cgMint === issuer.mint : null;
    }
  } catch {
    /* verification is best-effort */
  }
  // RWA detail surface (documented endpoint; also confirms the aggregate asset exists).
  try {
    await cgFetch(`/rwas/${stock.rwaId}`, TTL_LISTS);
  } catch {
    /* non-fatal */
  }

  const best = summary.bestVenue;
  const [{ points, note }, tickers] = await Promise.all([
    premiumSeriesFor(stock, best, summary.aggregatePriceUsd),
    rwaTickers(stock),
  ]);

  const now = new Date();
  return {
    ...summary,
    venues,
    premiumSeries: points,
    overnightDrift: computeOvernightDrift(points),
    premiumPool: best ? { poolAddress: best.poolAddress, poolName: best.poolName, dexName: best.dexName } : null,
    premiumReferenceNote: note,
    ...tickers,
    marketOpenNow: isUsMarketOpen(now),
    nextMarketEvent: nextMarketEventLabel(now),
    generatedAt: now.toISOString(),
    dataMode: dataMode(),
  };
}

/* ------------------------------------------------------------------ */
/* Issuer league                                                       */
/* ------------------------------------------------------------------ */

export async function getIssuerLeague(): Promise<{ issuers: IssuerLeagueRow[]; generatedAt: string; dataMode: string }> {
  const { data: list } = await cgFetch<Array<{ id: string; name: string }>>("/rwas/issuers/list", TTL_ISSUERS);
  const rows = await mapLimit(list ?? [], 4, async (entry) => {
    try {
      const { data } = await cgFetch<IssuerDetail>(`/rwas/issuers/${entry.id}`, TTL_ISSUERS);
      const tokens = data.tokens ?? [];
      return {
        id: entry.id,
        name: data.name ?? entry.name,
        marketCapUsd: num(data.market_cap),
        volume24hUsd: num(data.volume_24h),
        marketCapChange24hUsd: num(data.market_cap_change_24h),
        tokenCount: tokens.length,
        solanaTokenCount: tokens.filter((t) => t.platforms?.solana).length,
        image: data.image?.large ?? null,
        detailAvailable: true,
      } satisfies IssuerLeagueRow;
    } catch {
      return {
        id: entry.id,
        name: entry.name,
        marketCapUsd: null,
        volume24hUsd: null,
        marketCapChange24hUsd: null,
        tokenCount: null,
        solanaTokenCount: null,
        image: null,
        detailAvailable: false,
      } satisfies IssuerLeagueRow;
    }
  });
  const issuers: IssuerLeagueRow[] = rows.filter((r) => r != null) as IssuerLeagueRow[];
  issuers.sort((a, b) => (b.marketCapUsd ?? -1) - (a.marketCapUsd ?? -1));
  return { issuers, generatedAt: new Date().toISOString(), dataMode: dataMode() };
}

/* ------------------------------------------------------------------ */
/* Wallet (read-only)                                                  */
/* ------------------------------------------------------------------ */

export async function getWallet(addressRaw: string): Promise<WalletResult> {
  const address = addressRaw.trim();
  if (!isValidSolanaAddress(address)) {
    throw new ApiError(400, "That does not look like a Solana address (base58, 32–44 characters).");
  }
  const errors: string[] = [];

  const [accounts, solBalance, rwaMap] = await Promise.all([
    getTokenAccounts(address),
    getSolBalance(address),
    rwaMarkets().catch(() => new Map<string, RwaMarket>()),
  ]);

  // Build mint -> stock/issuer map from live issuer discovery + static fallbacks.
  const mintMap = new Map<string, { stock: StockConfig; issuer: DiscoveredIssuer }>();
  await mapLimit(STOCKS, 3, async (stock) => {
    const issuers = await issuerTokensForStock(stock);
    for (const issuer of issuers) mintMap.set(issuer.mint, { stock, issuer });
  });

  const matched = accounts.filter((a) => mintMap.has(a.mint));
  const prices = await tokenPrices(matched.map((m) => m.mint));

  const holdings: WalletHolding[] = [];
  for (const account of matched) {
    const { stock, issuer } = mintMap.get(account.mint) as { stock: StockConfig; issuer: DiscoveredIssuer };
    const aggregate = num(rwaMap.get(stock.rwaId)?.tokenized_market_data?.current_price);
    let price = prices.get(account.mint) ?? null;
    let bestVenue: WalletHolding["bestVenue"] = null;
    try {
      const venues = await venuesForMint(issuer, aggregate, new Map(WELL_KNOWN_COUNTERS));
      const deepest = [...venues].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
      price = reliableIssuerPrice(deepest, price, aggregate);
      const best = pickBestVenue(venues);
      if (best) {
        bestVenue = {
          dexName: best.dexName,
          poolName: best.poolName,
          score: best.score.total,
          premiumVsAggregate: best.premiumVsAggregate,
        };
      }
    } catch {
      errors.push(`Venue lookup for ${issuer.symbol} temporarily unavailable.`);
    }
    holdings.push({
      symbol: stock.symbol,
      issuerSymbol: issuer.symbol,
      issuerName: issuer.issuerName,
      mint: account.mint,
      amount: account.uiAmount,
      priceUsd: price,
      valueUsd: price != null ? price * account.uiAmount : null,
      bestVenue,
    });
  }
  holdings.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

  return {
    address,
    solBalance,
    holdings,
    totalValueUsd: holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0),
    tokenAccountCount: accounts.length,
    matchedCount: holdings.length,
    generatedAt: new Date().toISOString(),
    errors,
  };
}
