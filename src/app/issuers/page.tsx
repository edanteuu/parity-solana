import { getIssuerLeague } from "@/lib/parity";
import { fmtTimeUtc, fmtUsd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function IssuersPage() {
  let data: Awaited<ReturnType<typeof getIssuerLeague>> | null = null;
  let fatal: string | null = null;
  try {
    data = await getIssuerLeague();
  } catch (err) {
    fatal = err instanceof Error ? err.message : "Live data unavailable";
  }

  const solanaIssuers = data?.issuers.filter((i) => (i.solanaTokenCount ?? 0) > 0) ?? [];

  return (
    <>
      <section className="hero">
        <div className="hero-meta">
          <span className="badge green">CoinGecko RWA issuers</span>
          {data ? <span className="badge">Updated {fmtTimeUtc(data.generatedAt)}</span> : null}
          {data ? <span className={`badge ${data.dataMode === "public" ? "warn" : "green"}`}>{data.dataMode === "analyst" ? "CoinGecko Analyst" : "Public data mode"}</span> : null}
        </div>
        <h1>Issuer league</h1>
        <p className="lead">
          Who tokenizes the long tail? Every CoinGecko-tracked RWA issuer ranked by tokenized market cap, with the count that
          matters for Parity: how many of their tokens actually live on Solana.
        </p>
      </section>

      {fatal ? <div className="errorbox">Issuer data is temporarily unavailable ({fatal}). Refresh shortly — Parity does not invent league tables.</div> : null}

      {data ? (
        <>
          <div className="grid three" style={{ marginBottom: 14 }}>
            <div className="panel">
              <div className="small muted">Issuers tracked</div>
              <div className="price-big num">{data.issuers.length}</div>
            </div>
            <div className="panel">
              <div className="small muted">Issuers with Solana tokens</div>
              <div className="price-big num">{solanaIssuers.length}</div>
            </div>
            <div className="panel">
              <div className="small muted">Largest issuer by tokenized mcap</div>
              <div className="price-big" style={{ fontSize: 21 }}>{data.issuers[0]?.name ?? "—"}</div>
              <div className="small muted num">{fmtUsd(data.issuers[0]?.marketCapUsd, { compact: true })}</div>
            </div>
          </div>

          <section className="panel">
            <h2>All issuers, ranked by tokenized market cap</h2>
            <p className="sub">Solana token count is derived live from each issuer’s CoinGecko token platforms. “—” means that issuer detail call did not return — never a made-up number.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th># Issuer</th>
                    <th>Tokenized mcap</th>
                    <th>24h volume</th>
                    <th>Mcap Δ 24h</th>
                    <th>Tokens</th>
                    <th>On Solana</th>
                  </tr>
                </thead>
                <tbody>
                  {data.issuers.map((issuer, i) => (
                    <tr key={issuer.id} className={["xstocks-ecosystem", "backpack-securities-ecosystem", "ondo-tokenized-assets"].includes(issuer.id) ? "best-row" : ""}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                          <span className="stock-badge sm" aria-hidden="true">{issuer.name.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase()}</span>
                          <span>
                            <span className="muted num">{i + 1}. </span>
                            <strong>{issuer.name}</strong>
                            {["xstocks-ecosystem", "backpack-securities-ecosystem", "ondo-tokenized-assets"].includes(issuer.id) ? (
                              <span className="badge green" style={{ marginLeft: 8 }}>Parity venue issuer</span>
                            ) : null}
                            <div className="small muted mono">{issuer.id}</div>
                          </span>
                        </div>
                      </td>
                      <td className="num">{fmtUsd(issuer.marketCapUsd, { compact: true })}</td>
                      <td className="num">{fmtUsd(issuer.volume24hUsd, { compact: true })}</td>
                      <td className={`num ${issuer.marketCapChange24hUsd != null && issuer.marketCapChange24hUsd >= 0 ? "pos" : "neg"}`}>
                        {issuer.marketCapChange24hUsd == null ? "—" : `${issuer.marketCapChange24hUsd >= 0 ? "+" : "−"}${fmtUsd(Math.abs(issuer.marketCapChange24hUsd), { compact: true })}`}
                      </td>
                      <td className="num">{issuer.tokenCount ?? "—"}</td>
                      <td className="num">
                        {issuer.solanaTokenCount == null ? "—" : issuer.solanaTokenCount > 0 ? <span className="badge green">{issuer.solanaTokenCount} tokens</span> : "0"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="attribution">
              <strong>Data by CoinGecko API</strong> — <span className="mono">/rwas/issuers/list</span> + <span className="mono">/rwas/issuers/{"{id}"}</span>.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
