import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStockDetail } from "@/lib/parity";
import { STOCK_BY_SYMBOL } from "@/lib/stocks";
import { fmtDateEt, fmtInt, fmtPct, fmtPctFraction, fmtTimeUtc, fmtUsd } from "@/lib/format";
import { ScoreBadge, ScoreFormula } from "@/components/ScoreBadge";
import { PremiumChart } from "@/components/PremiumChart";
import { MintChip, ShareVerdict } from "@/components/ui";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }): Promise<Metadata> {
  const { symbol: raw } = await params;
  const symbol = raw.toUpperCase();
  const config = STOCK_BY_SYMBOL.get(symbol);
  const name = config?.name ?? symbol;
  const title = `${symbol} (${name}) on Solana — best venue, premium & Execution Score | Parity`;
  const description = `Live Solana venues for tokenized ${name} (${symbol}): every issuer pool ranked by Parity's Execution Score against the CoinGecko aggregate price, with 72-hour market-hours premium analytics and overnight drift. Data by CoinGecko API.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "Parity",
      images: [{ url: "/og.png", alt: `Parity — ${symbol} tokenized-stock venue intelligence on Solana` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og.png"],
    },
  };
}

function premClass(v: number | null): string {
  if (v == null) return "";
  return v > 0.0005 ? "neg" : v < -0.0005 ? "pos" : "";
}

export default async function StockPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  let detail: Awaited<ReturnType<typeof getStockDetail>> = null;
  let fatal: string | null = null;
  try {
    detail = await getStockDetail(symbol);
  } catch (err) {
    fatal = err instanceof Error ? err.message : "Live data unavailable";
  }
  if (!detail && !fatal) notFound();

  if (!detail) {
    return (
      <section className="hero">
        <Link href="/">← All stocks</Link>
        <h1>{symbol.toUpperCase()}</h1>
        <div className="errorbox">Live data for this stock is temporarily unavailable ({fatal}). No mock numbers here — refresh shortly.</div>
      </section>
    );
  }

  const best = detail.bestVenue;
  const drift = detail.overnightDrift;
  const driftGap =
    drift.marketOpenAvgPremium != null && drift.overnightAvgPremium != null
      ? drift.overnightAvgPremium - drift.marketOpenAvgPremium
      : null;
  const shareText = best
    ? `${detail.symbol} on Solana right now: best venue is ${best.dexName} (${best.issuerSymbol}/${best.counterSymbol ?? "pair"}) at ${fmtPctFraction(best.premiumVsAggregate)} vs the CoinGecko aggregate ${fmtUsd(detail.aggregatePriceUsd)}, ${fmtUsd(best.reserveUsd, { compact: true })} depth, Execution Score ${best.score.total.toFixed(1)}/100.${
        drift.overnightPeakPremium != null
          ? ` Overnight peak premium ${fmtPctFraction(drift.overnightPeakPremium)} while Wall Street slept.`
          : ""
      } Parity verdict — Data by CoinGecko API.`
    : `${detail.symbol} has no deep Solana venue yet. Tracked live by Parity — Data by CoinGecko API.`;

  return (
    <>
      <section className="hero" style={{ paddingBottom: 4 }}>
        <Link href="/">← All stocks</Link>
        <div className="stock-head" style={{ marginTop: 14 }}>
          <span className="stock-badge lg" aria-hidden="true">{detail.symbol.slice(0, 2)}</span>
          <div>
            <h1 style={{ margin: 0, fontSize: 38 }}>
              {detail.symbol} <span className="muted" style={{ fontSize: 18, fontWeight: 600 }}>{detail.name}</span>
            </h1>
            <div className="small muted">
              Tokenized {detail.assetType} · CoinGecko RWA <span className="mono">{detail.rwaId}</span>
            </div>
          </div>
        </div>
        <div className="hero-meta" style={{ marginTop: 12 }}>
          <span className={`badge ${detail.marketOpenNow ? "green" : ""}`}>
            <span className="dot" /> {detail.marketOpenNow ? "US market open" : "US market closed"} · {detail.nextMarketEvent}
          </span>
          <span className={`badge ${detail.dataMode === "public" ? "warn" : "green"}`}>
            {detail.dataMode === "analyst" ? "CoinGecko Analyst data" : "Public data mode"}
          </span>
          <span className="badge">Updated {fmtTimeUtc(detail.generatedAt)}</span>
        </div>
        <div className="grid three" style={{ marginTop: 8 }}>
          <div className="panel">
            <div className="small muted">CoinGecko aggregate price</div>
            <div className="price-big num">{fmtUsd(detail.aggregatePriceUsd)}</div>
            <div className="small">
              <span className={detail.aggregateChange24hPct != null && detail.aggregateChange24hPct >= 0 ? "pos" : "neg"}>
                {fmtPct(detail.aggregateChange24hPct)} 24h
              </span>
              <span className="muted"> · aggregate updated {fmtTimeUtc(detail.aggregateUpdatedAt)}</span>
            </div>
          </div>
          <div className="panel">
            <div className="small muted">Tokenized market cap (all issuers)</div>
            <div className="price-big num">{fmtUsd(detail.aggregateMarketCapUsd, { compact: true })}</div>
            <div className="small muted">24h volume {fmtUsd(detail.aggregateVolume24hUsd, { compact: true })}</div>
          </div>
          <div className="panel">
            <div className="small muted">Solana depth · venues</div>
            <div className="price-big num">{fmtUsd(detail.totalSolanaDepthUsd, { compact: true })}</div>
            <div className="small muted">
              {detail.venueCount} live pools · {fmtUsd(detail.totalSolanaVolume24hUsd, { compact: true })} 24h volume
            </div>
          </div>
        </div>
      </section>

      {detail.errors.length ? (
        <div className="notice" style={{ margin: "12px 0" }}>
          Partial data: {detail.errors.join(" ")}
        </div>
      ) : null}

      {best ? (
        <section className="verdict" style={{ marginTop: 14 }}>
          <div className="small" style={{ color: "var(--green)", fontWeight: 800, letterSpacing: 1 }}>BEST VENUE NOW</div>
          <h2>
            Trade {detail.symbol} on {best.dexName} via {best.issuerSymbol}
            {best.counterSymbol ? `/${best.counterSymbol}` : ""} —{" "}
            <span className={premClass(best.premiumVsAggregate)}>{fmtPctFraction(best.premiumVsAggregate)}</span> vs aggregate
          </h2>
          <p className="why">
            Execution Score <strong>{best.score.total.toFixed(1)}/100</strong> (depth {best.score.depth}/40 · turnover{" "}
            {best.score.turnover}/25 · fairness {best.score.fairness}/25 · activity {best.score.activity}/10).{" "}
            {fmtUsd(best.reserveUsd, { compact: true })} reserve, {fmtUsd(best.volume24hUsd, { compact: true })} traded in
            24h across {fmtInt(best.tx24h)} transactions. Pool price {fmtUsd(best.priceUsd)} vs CoinGecko aggregate{" "}
            {fmtUsd(detail.aggregatePriceUsd)}.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <ShareVerdict text={shareText} />
            <a className="btn ghost" href={`https://solscan.io/account/${best.poolAddress}`} target="_blank" rel="noreferrer">
              Pool on Solscan
            </a>
            <MintChip mint={best.poolAddress} label="pool" />
          </div>
          <p className="attribution">
            <strong>Data by CoinGecko API</strong> · verdict computed live from CoinGecko aggregate + Solana pool data. Not financial advice.
          </p>
        </section>
      ) : (
        <section className="panel" style={{ marginTop: 14 }}>
          <h2>No deep Solana venue yet</h2>
          <p className="sub">
            No Solana pool for {detail.symbol} currently clears Parity’s $10,000 depth bar with live data. That is the honest
            answer — venues will appear here automatically as liquidity arrives.
          </p>
        </section>
      )}

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Issuers on Solana</h2>
        <p className="sub">Same underlying stock, different tokenized claims. Premium is each issuer token vs the CoinGecko aggregate.</p>
        <div className="grid two">
          {detail.issuers.map((issuer) => (
            <div key={`${issuer.issuerId}-${issuer.mint}`} className="panel" style={{ background: "var(--bg2)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 17 }}>
                  {issuer.symbol} <span className="muted" style={{ fontWeight: 600, fontSize: 13 }}>{issuer.issuerName}</span>
                </strong>
                <span className={`num ${premClass(issuer.premiumVsAggregate)}`} style={{ fontWeight: 800 }}>
                  {fmtPctFraction(issuer.premiumVsAggregate)}
                </span>
              </div>
              <div className="price-big num" style={{ fontSize: 22, margin: "6px 0" }}>
                {fmtUsd(issuer.priceUsd)}
              </div>
              {issuer.priceUsd == null ? (
                <div className="small" style={{ color: "var(--amber)" }}>
                  No reliable Solana price yet — this issuer’s pools are thin, so Parity shows no price rather than a dust-pool quote.
                </div>
              ) : null}
              <div className="kv">
                <span className="k">Solana depth (its pools)</span>
                <span className="v num">{fmtUsd(issuer.totalReserveUsd, { compact: true })}</span>
              </div>
              <div className="kv">
                <span className="k">Pools</span>
                <span className="v num">{issuer.poolCount}</span>
              </div>
              <div className="kv">
                <span className="k">Market cap</span>
                <span className="v num">{issuer.marketCapUsd != null ? fmtUsd(issuer.marketCapUsd, { compact: true }) : "— (Solana depth shown)"}</span>
              </div>
              <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <MintChip mint={issuer.mint} label="mint" />
                {issuer.mintVerifiedViaCoinGecko ? <span className="badge green">Mint verified via CoinGecko</span> : null}
                {issuer.coinId ? (
                  <a className="small" href={`https://www.coingecko.com/en/coins/${issuer.coinId}`} target="_blank" rel="noreferrer">
                    CoinGecko coin →
                  </a>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        <p className="attribution">
          <strong>Data by CoinGecko API</strong> — issuer discovery via <span className="mono">/rwas/issuers/{"{id}"}</span>, prices via on-chain token price.
        </p>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Solana venues ranked by Execution Score</h2>
        <p className="sub">Every live Solana pool for every {detail.symbol} issuer token. Premium is vs the CoinGecko aggregate {fmtUsd(detail.aggregatePriceUsd)}.</p>
        {detail.venues.length === 0 ? (
          <div className="notice">No live Solana pools returned for {detail.symbol} right now. Parity shows venues only from live pool data.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Venue</th>
                  <th>Score</th>
                  <th>Price</th>
                  <th>Premium</th>
                  <th>Reserve</th>
                  <th>Vol 24h</th>
                  <th>Tx 24h</th>
                  <th>24h Δ</th>
                </tr>
              </thead>
              <tbody>
                {detail.venues.map((v) => (
                  <tr key={v.poolAddress} className={best && v.poolAddress === best.poolAddress ? "best-row" : ""}>
                    <td>
                      <div style={{ fontWeight: 700 }}>
                        {v.dexName} <span className="muted" style={{ fontWeight: 600 }}>{v.poolName}</span>
                        {best && v.poolAddress === best.poolAddress ? <span className="badge green" style={{ marginLeft: 8 }}>Best now</span> : null}
                        {v.thin ? <span className="badge warn" style={{ marginLeft: 8 }}>Thin</span> : null}
                      </div>
                      <div className="small muted">
                        {v.issuerName} · <a href={`https://solscan.io/account/${v.poolAddress}`} target="_blank" rel="noreferrer">Solscan pool</a>
                      </div>
                    </td>
                    <td>
                      <ScoreBadge score={v.score} />
                      <div className="small muted num">
                        D{v.score.depth} · T{v.score.turnover} · F{v.score.fairness} · A{v.score.activity}
                      </div>
                    </td>
                    <td className="num">{fmtUsd(v.priceUsd)}</td>
                    <td className={`num ${premClass(v.premiumVsAggregate)}`}>{fmtPctFraction(v.premiumVsAggregate)}</td>
                    <td className="num">{fmtUsd(v.reserveUsd, { compact: true })}</td>
                    <td className="num">{fmtUsd(v.volume24hUsd, { compact: true })}</td>
                    <td className="num">
                      {fmtInt(v.tx24h)}
                      <div className="small muted">{fmtInt(v.buyers24h)} buyers · {fmtInt(v.sellers24h)} sellers</div>
                    </td>
                    <td className={`num ${v.priceChange24hPct != null && v.priceChange24hPct >= 0 ? "pos" : "neg"}`}>{fmtPct(v.priceChange24hPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="attribution">
          <strong>Data by CoinGecko API</strong> — pools via CoinGecko on-chain / GeckoTerminal <span className="mono">/networks/solana/tokens/{"{mint}"}/pools</span>.
        </p>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Premium through the US market day</h2>
        <p className="sub">
          {detail.premiumPool
            ? `Best venue: ${detail.premiumPool.dexName} · ${detail.premiumPool.poolName}. ${detail.premiumReferenceNote}`
            : detail.premiumReferenceNote}
        </p>
        <PremiumChart points={detail.premiumSeries} />
        {drift.marketOpenAvgPremium == null && drift.overnightAvgPremium == null && drift.overnightPeakPremium == null ? (
          <div className="notice" style={{ marginTop: 12 }}>
            Overnight drift stats need a few more hours of premium history on both sides of the US bell — they appear here
            automatically once this venue has at least ~6 hourly premium points. No placeholder numbers until then.
          </div>
        ) : (
          <>
            <div className="drift-row">
              <div className="drift-stat">
                <div className="drift-label">Market-open avg premium</div>
                <div className={`drift-value num ${premClass(drift.marketOpenAvgPremium)}`}>
                  {fmtPctFraction(drift.marketOpenAvgPremium)}
                </div>
                <div className="small muted">
                  {drift.marketOpenPoints} hourly points while Wall Street was open (09:30–16:00 ET)
                </div>
              </div>
              <div className="drift-stat">
                <div className="drift-label">Overnight avg premium</div>
                <div className={`drift-value num ${premClass(drift.overnightAvgPremium)}`}>
                  {fmtPctFraction(drift.overnightAvgPremium)}
                </div>
                <div className="small muted">
                  {drift.overnightPoints} hourly points with the market closed
                  {driftGap != null ? (
                    <>
                      {" "}· <span className={premClass(driftGap)}>{fmtPctFraction(driftGap)}</span> vs market-open
                    </>
                  ) : null}
                </div>
              </div>
              <div className="drift-stat">
                <div className="drift-label">Overnight peak</div>
                <div className={`drift-value num ${premClass(drift.overnightPeakPremium)}`}>
                  {fmtPctFraction(drift.overnightPeakPremium)}
                </div>
                <div className="small muted">
                  Largest overnight dislocation
                  {drift.overnightPeakTs != null ? <> · {fmtDateEt(drift.overnightPeakTs)}</> : null}
                </div>
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              Split of the last ~{Math.round(drift.windowHours)}h of best-venue premium at the US bell. Tokenized stocks
              trade 24/7 — the gap between the two averages is what overnight crypto flow does to parity.
            </p>
          </>
        )}
        <p className="attribution">
          <strong>Data by CoinGecko API</strong> — hourly pool OHLCV + CoinGecko market chart reference.
        </p>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Cross-venue tickers (CoinGecko RWA)</h2>
        <p className="sub">{detail.tickersNote}</p>
        {detail.tickers.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Market</th>
                  <th>Pair</th>
                  <th>Last</th>
                  <th>Volume</th>
                  <th>Trust</th>
                </tr>
              </thead>
              <tbody>
                {detail.tickers.map((t, i) => (
                  <tr key={i}>
                    <td>{t.tradeUrl ? <a href={t.tradeUrl} target="_blank" rel="noreferrer">{t.market}</a> : t.market}</td>
                    <td className="mono">{t.base}/{t.target}</td>
                    <td className="num">{fmtUsd(t.lastUsd)}</td>
                    <td className="num">{fmtUsd(t.volumeUsd, { compact: true })}</td>
                    <td>{t.trustScore ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="notice">
            {detail.tickersStatus === "analyst-required"
              ? "Analyst data locked in public mode — the Solana ranking above remains fully live. Set COINGECKO_API_KEY on the server to unlock RWA tickers."
              : "No ticker rows to show right now."}
          </div>
        )}
        <p className="attribution">
          <strong>Data by CoinGecko API</strong> — <span className="mono">/rwas/{detail.rwaId}/tickers</span>.
        </p>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Score formula</h2>
        <p className="sub">The same public formula on every stock. Thin venues (&lt; $10,000 reserve) cannot win while a deep venue exists.</p>
        <ScoreFormula />
      </section>
    </>
  );
}
