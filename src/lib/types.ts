export interface StockConfig {
  symbol: string; // NVDA
  name: string;
  rwaId: string; // CoinGecko RWA id, e.g. nvidia
  xstockSymbol: string; // NVDAx
  xstockCoinId: string; // nvidia-xstock
  xstockMint: string; // verified Solana mint (fallback if issuer discovery fails)
  backpackSymbol: string; // NVDA
  backpackMintFallback?: string; // verified in spike for NVDA/TSLA/SPY
  assetType: "stock" | "etf";
}

export interface IssuerToken {
  issuerId: string;
  issuerName: string;
  symbol: string;
  coinId: string | null;
  mint: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  premiumVsAggregate: number | null; // fraction, e.g. 0.004 = +0.4%
  totalReserveUsd: number | null;
  poolCount: number;
  mintVerifiedViaCoinGecko: boolean | null;
}

export interface Venue {
  poolAddress: string;
  poolName: string;
  dexId: string;
  dexName: string;
  issuerSymbol: string;
  issuerName: string;
  mint: string;
  counterSymbol: string | null;
  priceUsd: number | null;
  premiumVsAggregate: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  volume1hUsd: number;
  tx24h: number;
  buyers24h: number;
  sellers24h: number;
  priceChange24hPct: number | null;
  poolCreatedAt: string | null;
  score: ScoreBreakdown;
  thin: boolean;
}

export interface ScoreBreakdown {
  total: number;
  depth: number; // /40
  turnover: number; // /25
  fairness: number; // /25
  activity: number; // /10
}

export interface PremiumPoint {
  ts: number; // unix seconds
  poolClose: number;
  reference: number | null;
  premium: number | null; // fraction
  marketOpen: boolean;
  volumeUsd: number;
}

export interface StockSummary {
  symbol: string;
  name: string;
  rwaId: string;
  assetType: string;
  image: string | null;
  aggregatePriceUsd: number | null;
  aggregateMarketCapUsd: number | null;
  aggregateVolume24hUsd: number | null;
  aggregateChange24hPct: number | null;
  aggregateUpdatedAt: string | null;
  issuers: IssuerToken[];
  bestVenue: Venue | null;
  venueCount: number;
  totalSolanaDepthUsd: number;
  totalSolanaVolume24hUsd: number;
  errors: string[];
}

/**
 * Market-open vs market-closed ("overnight") premium split over the 72h
 * premium window. Averages are fractions (0.004 = +0.4%) and stay null when
 * the window has too few points on that side of the bell — Parity never
 * prints a drift stat it cannot support with data.
 */
export interface OvernightDrift {
  marketOpenAvgPremium: number | null;
  overnightAvgPremium: number | null;
  /** Signed premium of the largest overnight dislocation (|premium| max while closed). */
  overnightPeakPremium: number | null;
  overnightPeakTs: number | null; // unix seconds of the peak point
  marketOpenPoints: number;
  overnightPoints: number;
  windowHours: number;
}

export interface StockDetail extends StockSummary {
  venues: Venue[];
  premiumSeries: PremiumPoint[];
  overnightDrift: OvernightDrift;
  premiumPool: { poolAddress: string; poolName: string; dexName: string } | null;
  premiumReferenceNote: string;
  tickersStatus: "ok" | "analyst-required" | "unavailable";
  tickersNote: string;
  tickers: Array<{
    market: string;
    base: string;
    target: string;
    lastUsd: number | null;
    volumeUsd: number | null;
    trustScore: string | null;
    tradeUrl: string | null;
  }>;
  marketOpenNow: boolean;
  nextMarketEvent: string;
  generatedAt: string;
  dataMode: "analyst" | "public";
}

export interface IssuerLeagueRow {
  id: string;
  name: string;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  marketCapChange24hUsd: number | null;
  tokenCount: number | null;
  solanaTokenCount: number | null;
  image: string | null;
  detailAvailable: boolean;
}

export interface WalletHolding {
  symbol: string;
  issuerSymbol: string;
  issuerName: string;
  mint: string;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  bestVenue: { dexName: string; poolName: string; score: number; premiumVsAggregate: number | null } | null;
}

export interface WalletResult {
  address: string;
  solBalance: number | null;
  holdings: WalletHolding[];
  totalValueUsd: number;
  tokenAccountCount: number;
  matchedCount: number;
  generatedAt: string;
  errors: string[];
}
