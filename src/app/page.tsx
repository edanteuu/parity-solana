import Link from "next/link";
import { getStocksOverview } from "@/lib/parity";
import { fmtPct, fmtPctFraction, fmtTimeUtc, fmtUsd } from "@/lib/format";
import { ScoreBadge, ScoreFormula } from "@/components/ScoreBadge";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function premClass(v: number | null): string {
  if (v == null) return "";
  return v > 0.0005 ? "neg" : v < -0.0005 ? "pos" : "";
}

export default async function HomePage() {
  let data: Awaited<ReturnType<typeof getStocksOverview>> | null = null;
  let fatal: string | null = null;
  try {
    data = await getStocksOverview();
  } catch (err) {
    fatal = err instanceof Error ? err.message : "Live data unavailable";
  }

  const totalDepth = data?.stocks.reduce((s, x) => s + x.totalSolanaDepthUsd, 0) ?? 0;
  const totalVenues = data?.stocks.reduce((s, x) => s + x.venueCount, 0) ?? 0;

  return (
    <>
      <section className="hero">
        <div className="hero-meta">
          <span className="badge green">Solana · tokenized stocks</span>
          <span className="badge">xStocks + Backpack Securities + Ondo</span>
          <span className="badge">Execution Score</span>
        </div>
        <h1>
          Which Solana venue gives you the <span className="accent">fairest price</span> for a tokenized stock — right now?
        </h1>
        <p className="lead">
          Tokenized stocks trade 24/7 on Solana, but the underlying market sleeps. Parity puts every issuer and every Solana
          pool for NVDA, TSLA, SPY and friends side by side against the CoinGecko aggregate price, then scores each venue on
          depth, turnover, fairness and activity — so “trade here, not there” is one glance, not five tabs.
        </p>
        {data ? (
          <div className="hero-meta">
            <span className="badge">
              <span className="dot" /> Live · {data.stocks.length} stocks · {totalVenues} top Solana venues scored · {fmtUsd(totalDepth, { compact: true })} total Solana depth
            </span>
            <span className="badge">Updated {fmtTimeUtc(data.generatedAt)}</span>
            <span className={`badge ${data.dataMode === "public" ? "warn" : "green"}`}>
              {data.dataMode === "analyst" ? "CoinGecko Analyst" : "Public data mode — Analyst unlocks RWA tickers"}
            </span>
          </div>
        ) : null}
      </section>

      {fatal ? (
        <div className="errorbox">
          Live market data is temporarily unavailable ({fatal}). Parity never fills gaps with mock numbers — refresh in a moment
          and the real venues will be back.
        </div>
      ) : null}
      {data?.errors.length ? (
        <div className="notice" style={{ marginBottom: 14 }}>
          Partial data: {data.errors.join(" ")} Everything shown below is still live from the providers that responded.
        </div>
      ) : null}

      {data && (data.insights.biggestDislocation || data.insights.deepestVenue) ? (
        <>
          <div className="insight-strip">
            {data.insights.biggestDislocation ? (
              <Link href={`/stock/${data.insights.biggestDislocation.symbol}`} className="panel insight-chip">
                <div className="insight-label amber">Biggest dislocation right now</div>
                <div className="insight-main">
                  {data.insights.biggestDislocation.symbol} · {data.insights.biggestDislocation.dexName}{" "}
                  <span className="muted">
                    {data.insights.biggestDislocation.issuerSymbol}
                    {data.insights.biggestDislocation.counterSymbol
                      ? `/${data.insights.biggestDislocation.counterSymbol}`
                      : ""}
                  </span>
                </div>
                <div className="insight-sub">
                  Trading{" "}
                  <span className={`num ${premClass(data.insights.biggestDislocation.premiumVsAggregate)}`}>
                    {fmtPctFraction(data.insights.biggestDislocation.premiumVsAggregate)}
                  </span>{" "}
                  vs the CoinGecko aggregate — the farthest-from-parity deep venue across all {data.stocks.length} stocks (
                  {fmtUsd(data.insights.biggestDislocation.reserveUsd, { compact: true })} reserve, score{" "}
                  {data.insights.biggestDislocation.scoreTotal.toFixed(1)}).
                </div>
              </Link>
            ) : null}
            {data.insights.deepestVenue ? (
              <Link href={`/stock/${data.insights.deepestVenue.symbol}`} className="panel insight-chip">
                <div className="insight-label cyan">Deepest venue right now</div>
                <div className="insight-main">
                  {data.insights.deepestVenue.symbol} · {data.insights.deepestVenue.dexName}{" "}
                  <span className="muted">
                    {data.insights.deepestVenue.issuerSymbol}
                    {data.insights.deepestVenue.counterSymbol ? `/${data.insights.deepestVenue.counterSymbol}` : ""}
                  </span>
                </div>
                <div className="insight-sub">
                  <span className="num">{fmtUsd(data.insights.deepestVenue.reserveUsd, { compact: true })}</span> reserve —
                  the largest single Solana pool for any tracked stock, at{" "}
                  <span className={`num ${premClass(data.insights.deepestVenue.premiumVsAggregate)}`}>
                    {fmtPctFraction(data.insights.deepestVenue.premiumVsAggregate)}
                  </span>{" "}
                  vs aggregate (score {data.insights.deepestVenue.scoreTotal.toFixed(1)}).
                </div>
              </Link>
            ) : null}
          </div>
          <p className="attribution" style={{ marginTop: 0, marginBottom: 14 }}>
            <strong>Data by CoinGecko API</strong> — insights computed live from the same venue set scored below; thin
            venues (&lt; $10,000 reserve) are excluded from the dislocation pick.
          </p>
        </>
      ) : null}

      {data ? (
        <div className="grid stocks">
          {data.stocks.map((s) => (
            <Link key={s.symbol} href={`/stock/${s.symbol}`} className="panel stock-card">
              <div className="stock-head">
                <span className="stock-badge" aria-hidden="true">{s.symbol.slice(0, 2)}</span>
                <div>
                  <div className="stock-sym">{s.symbol}</div>
                  <div className="stock-name">{s.name}</div>
                </div>
                <span style={{ marginLeft: "auto" }} className={s.aggregateChange24hPct != null && s.aggregateChange24hPct >= 0 ? "pos num" : "neg num"}>
                  {fmtPct(s.aggregateChange24hPct)}
                </span>
              </div>
              <div className="price-big num">{fmtUsd(s.aggregatePriceUsd)}</div>
              <div className="small muted">CoinGecko aggregate RWA price · {s.assetType}</div>
              {s.bestVenue ? (
                <>
                  <div className="kv">
                    <span className="k">Best Solana venue</span>
                    <span className="v">
                      {s.bestVenue.dexName} · {s.bestVenue.issuerSymbol}
                    </span>
                  </div>
                  <div className="kv">
                    <span className="k">Venue premium</span>
                    <span className={`v num ${premClass(s.bestVenue.premiumVsAggregate)}`}>
                      {fmtPctFraction(s.bestVenue.premiumVsAggregate)}
                    </span>
                  </div>
                  <div className="kv">
                    <span className="k">Execution Score</span>
                    <span className="v">
                      <ScoreBadge score={s.bestVenue.score} />
                    </span>
                  </div>
                </>
              ) : (
                <div className="kv">
                  <span className="k">Best Solana venue</span>
                  <span className="v">No deep Solana venue yet</span>
                </div>
              )}
              <div className="kv">
                <span className="k">Solana depth · top venues</span>
                <span className="v num">
                  {fmtUsd(s.totalSolanaDepthUsd, { compact: true })} · {s.venueCount}
                </span>
              </div>
              <div className="kv">
                <span className="k">Issuers on Solana</span>
                <span className="v">{s.issuers.map((i) => i.symbol).join(" · ") || "—"}</span>
              </div>
              {s.errors.length ? <div className="small" style={{ color: "var(--amber)", marginTop: 8 }}>{s.errors[0]}</div> : null}
            </Link>
          ))}
        </div>
      ) : null}

      <section className="panel" style={{ marginTop: 22 }}>
        <h2>How the Execution Score works</h2>
        <p className="sub">
          Every venue is scored 0–100 from live pool data. The formula is public — no black box, no paid placement. Venues with
          under $10,000 of reserve are flagged thin and cannot win “best venue” while a deep venue exists.
        </p>
        <ScoreFormula />
        <p className="attribution">
          <strong>Data by CoinGecko API</strong> — aggregate RWA prices from CoinGecko <span className="mono">/rwas/markets</span>,
          Solana pools from CoinGecko on-chain / GeckoTerminal. Premium = venue price vs aggregate.
        </p>
      </section>

      <section className="panel" style={{ marginTop: 14 }}>
        <h2>Why parity breaks at night</h2>
        <p className="sub" style={{ marginBottom: 0 }}>
          Wall Street closes at 16:00 ET; NVDAx does not. Overnight, Solana venues price the stock on crypto flow alone and can
          drift a percent or more from fair value before the next open snaps them back. Open any stock above: under its
          premium chart, Parity splits the last 72 hours at the bell — market-open average premium vs overnight average,
          plus the overnight peak dislocation. That gap is the story Parity exists to tell.
        </p>
      </section>
    </>
  );
}
