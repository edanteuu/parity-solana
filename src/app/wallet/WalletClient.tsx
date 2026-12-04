"use client";

import { useState } from "react";
import Link from "next/link";
import type { WalletResult } from "@/lib/types";
import { fmtPctFraction, fmtUsd } from "@/lib/format";
import { MintChip } from "@/components/ui";

export function WalletClient() {
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WalletResult | null>(null);

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/wallet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: address.trim() }),
      });
      const json = (await res.json()) as WalletResult & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `Lookup failed (${res.status})`);
      setResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <form onSubmit={lookup} className="panel" style={{ marginBottom: 14 }}>
        <label htmlFor="addr" style={{ fontWeight: 700, display: "block", marginBottom: 8 }}>
          Solana address (read-only — no signing, no wallet connect)
        </label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 420px" }}>
            <input
              id="addr"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 7xKz…  (paste any Solana wallet address)"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button className="btn" type="submit" disabled={loading || address.trim().length < 32}>
            {loading ? "Reading Solana…" : "Price my tokenized stocks"}
          </button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Parity calls <span className="mono">getTokenAccountsByOwner</span> on a public Solana RPC for both the SPL Token and
          Token-2022 programs, matches your mints against live CoinGecko issuer discovery, and prices them with CoinGecko
          on-chain data. Your address is never stored.
        </p>
      </form>

      {error ? <div className="errorbox">{error}</div> : null}
      {loading ? <div className="skeleton" aria-label="Loading wallet holdings" /> : null}

      {result ? (
        <>
          <div className="grid three" style={{ marginBottom: 14 }}>
            <div className="panel">
              <div className="small muted">Tokenized-stock value</div>
              <div className="price-big num">{fmtUsd(result.totalValueUsd)}</div>
              <div className="small muted">{result.matchedCount} matched holding(s)</div>
            </div>
            <div className="panel">
              <div className="small muted">SOL balance</div>
              <div className="price-big num">{result.solBalance == null ? "—" : `${result.solBalance.toFixed(4)} SOL`}</div>
              <div className="small muted">Read via Solana RPC getBalance</div>
            </div>
            <div className="panel">
              <div className="small muted">Token accounts scanned</div>
              <div className="price-big num">{result.tokenAccountCount}</div>
              <div className="small muted">SPL Token + Token-2022, balance &gt; 0</div>
            </div>
          </div>

          {result.errors.length ? <div className="notice" style={{ marginBottom: 12 }}>{result.errors.join(" ")}</div> : null}

          {result.holdings.length === 0 ? (
            <div className="panel">
              <h2>No tokenized-stock holdings found</h2>
              <p className="sub" style={{ marginBottom: 0 }}>
                This address holds none of Parity’s tracked Solana stock tokens (xStocks / Backpack Securities / Ondo for NVDA, TSLA,
                SPY, AAPL, MSFT, AMZN, META, GOOGL, COIN, MSTR, QQQ) right now. Try an address that holds NVDAx — or open a
                stock page to see where you would buy it best.
              </p>
            </div>
          ) : (
            <section className="panel">
              <h2>Your tokenized stocks, priced live</h2>
              <p className="sub">Best venue is the current Execution Score winner for that exact issuer token.</p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Holding</th>
                      <th>Amount</th>
                      <th>Price</th>
                      <th>Value</th>
                      <th>Best venue now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.holdings.map((h) => (
                      <tr key={h.mint}>
                        <td>
                          <Link href={`/stock/${h.symbol}`} style={{ fontWeight: 800 }}>
                            {h.issuerSymbol}
                          </Link>{" "}
                          <span className="muted">{h.issuerName}</span>
                          <div style={{ marginTop: 6 }}>
                            <MintChip mint={h.mint} label="mint" />
                          </div>
                        </td>
                        <td className="num">{h.amount.toLocaleString("en-US", { maximumFractionDigits: 6 })}</td>
                        <td className="num">{fmtUsd(h.priceUsd)}</td>
                        <td className="num" style={{ fontWeight: 750 }}>{fmtUsd(h.valueUsd)}</td>
                        <td>
                          {h.bestVenue ? (
                            <>
                              <div style={{ fontWeight: 700 }}>
                                {h.bestVenue.dexName} <span className="muted">{h.bestVenue.poolName}</span>
                              </div>
                              <div className="small muted">
                                Score {h.bestVenue.score.toFixed(1)} · premium {fmtPctFraction(h.bestVenue.premiumVsAggregate)}
                              </div>
                            </>
                          ) : (
                            "No deep venue yet"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="attribution">
                <strong>Data by CoinGecko API</strong> · holdings read from Solana mainnet via public RPC. Read-only — Parity
                cannot move funds.
              </p>
            </section>
          )}
        </>
      ) : null}
    </>
  );
}
