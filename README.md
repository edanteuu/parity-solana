# Parity — tokenized-stock venue intelligence on Solana

**Parity answers one question: which Solana venue gives you the fairest price for a tokenized stock — right now?**

Tokenized stocks trade 24/7 on Solana, but the underlying US market sleeps. The same share of NVDA exists as NVDAx (xStocks), NVDA (Backpack Securities) and NVDAon (Ondo), each trading in dozens of Solana pools at slightly different prices. Parity puts every issuer token and every Solana pool side by side against the CoinGecko aggregate RWA price, computes each venue's premium/discount, and ranks venues with a transparent **Execution Score** — so "trade here, not there" is one glance, not five tabs.

Built for **Long Tail: a CoinGecko API Hackathon on Solana** (Superteam Earn, Analytics / data / media track). All data screens carry "Data by CoinGecko API" attribution.

## What it does

- **Stock grid (home)** — 11 tokenized stocks/ETFs (NVDA, TSLA, SPY, AAPL, MSFT, AMZN, META, GOOGL, COIN, MSTR, QQQ): CoinGecko aggregate RWA price, best Solana venue + its premium and Execution Score, total Solana depth, issuers live on Solana — led by a live insight strip naming the biggest dislocation and the deepest venue across all stocks right now.
- **Stock page** — a "Best venue now" verdict card with copyable share text; issuer cards (xStocks / Backpack Securities / Ondo) with Solana mints, depth and premium vs aggregate; every live Solana pool ranked by Execution Score (price, premium, reserve, 24h volume, 24h transactions, Solscan links); a 72-hour **market-hours premium chart** (US market 09:30–16:00 ET Mon–Fri shaded — tokenized stocks keep trading overnight, and the chart shows what that costs) with **overnight drift stats** (market-open vs overnight average premium + overnight peak); RWA ticker venues when an Analyst key is configured.
- **Issuer league** — all 34 CoinGecko RWA issuers ranked by tokenized market cap, with Solana token counts.
- **Wallet view** — paste any Solana address: read-only `getTokenAccountsByOwner` lookup prices its tokenized-stock holdings and shows the best exit venue per holding. No wallet connect, no signing.

## What's new in v2

- **Overnight drift stats (stock page)** — under the 72-hour premium chart, Parity splits the best venue's premium at the US bell: **market-open average premium** vs **overnight average premium** (market closed, incl. weekends), the gap between them, and the **overnight peak** — the largest overnight dislocation with its timestamp. Computed from the same hourly premium series the chart draws (`computeOvernightDrift` in `src/lib/marketHours.ts`, unit-tested); buckets with too few points stay blank rather than printing noise. The verdict share text now carries the overnight peak too.
- **"Biggest dislocation right now" strip (home)** — two live insight chips above the stock grid: the non-thin venue trading farthest from parity across all 11 stocks, and the deepest single Solana pool overall. Derived server-side from the exact venue set the grid renders (`src/lib/insights.ts`, unit-tested) — thin venues are excluded from the dislocation pick, and each chip links to its stock page.
- **Social meta** — OpenGraph + Twitter `summary_large_image` cards in the root layout and per-stock `generateMetadata` (symbol-templated, no fetch at metadata time), with a static `public/og.png` share image.

No new endpoints and no new dependencies in v2; the Execution Score formula, thin-venue/dust-pool guards, and "Data by CoinGecko API" attribution on every data screen are unchanged.

## Execution Score (0–100, formula shown in the UI)

| Component | Points | Formula |
|---|---|---|
| Depth | 40 | log₁₀(reserve + 1) / 6.4, capped — deeper pools move less on your trade |
| Turnover | 25 | min(1, (24h volume / reserve) / 2) — active pools price closer to fair |
| Fairness | 25 | max(0, 1 − \|premium\| / 3%) — at parity with the aggregate = full marks |
| Activity | 10 | log₁₀(24h transactions + 1) / 4.5 |

Venues with under $10,000 reserve are flagged **thin** and cannot win "best venue" while a deep venue exists. Prices from dust pools that deviate >5% from the aggregate are treated as unreliable and shown as "no reliable price yet" rather than a fake premium (this matters: Ondo's Solana pools are currently dust, and one quoted NVDAon at $226 vs a $154 aggregate).

## How this goes beyond the Builder Kit issuer-comparison recipe

The CoinGecko Builder Kit's RWA recipe compares issuer tokens for one asset. Parity keeps that foundation (aggregate vs per-issuer prices from `/rwas/*`) and adds three original layers:

1. **Execution scoring** — a published, unit-tested formula that ranks *venues*, not just tokens, across three issuers and every Solana DEX (Raydium CLMM, Orca, Meteora, Hadron, ZeroFi, Byreal…). The recipe stops at "which issuer is cheaper"; Parity answers "where do I actually get the fairest fill, accounting for depth and turnover?"
2. **Market-hours premium analytics** — hourly pool OHLCV aligned against the aggregate price history, with US market hours shaded, showing how premiums widen overnight and on weekends when the underlying market is closed.
3. **Read-only wallet view** — Solana-native holdings pricing via JSON-RPC with the best exit venue per position. No signing, works for any address.

Issuer Solana mints are discovered dynamically from `/rwas/issuers/{id}` (`tokens[].platforms.solana`) with spike-verified static fallbacks, and the xStocks mint is cross-verified against `/coins/{id}` `detail_platforms` on screen ("Mint verified via CoinGecko").

## Architecture

Next.js 15 (App Router, TypeScript). All API keys live **server-side only** in Route Handlers — nothing reaches the browser bundle. In-memory TTL cache with stale fallback on upstream errors (prices 60s, pools 120s, lists 10min, issuers 15min), retries with backoff, and honest empty/error states everywhere — there are no mock numbers in this app.

**Data modes**

- **Analyst mode** (`COINGECKO_API_KEY` set): CoinGecko Pro base `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key`, on-chain data via the CoinGecko on-chain Pro base. Unlocks `/rwas/{id}/tickers` and `/rwas/{id}/market_chart`.
- **Public mode** (no key): public CoinGecko + GeckoTerminal public API. The app shows a "Public data mode" badge and the RWA-tickers panel explains the Analyst gate instead of faking rows.

## Endpoints used (all server-side)

**CoinGecko**

| Endpoint | Used for |
|---|---|
| `GET /rwas/list` | RWA universe + images |
| `GET /rwas/markets?ids=…` | Aggregate tokenized price / mcap / volume per stock |
| `GET /rwas/{id}` | Stock detail (name, asset type) |
| `GET /rwas/{id}/tickers` | CEX/DEX ticker venues (Analyst; 401 handled gracefully) |
| `GET /rwas/{id}/market_chart` | Aggregate price history for the premium chart (Analyst; falls back to coin market chart) |
| `GET /rwas/issuers/list` | Issuer league universe (34 issuers) |
| `GET /rwas/issuers/{id}` | Issuer detail + dynamic Solana mint discovery |
| `GET /coins/markets?category=xstocks-ecosystem` | xStock token market data |
| `GET /coins/{id}` | Solana mint verification via `detail_platforms.solana.contract_address` |
| `GET /coins/{id}/market_chart` | Reference price history fallback for the premium chart |

**GeckoTerminal (CoinGecko on-chain)**

| Endpoint | Used for |
|---|---|
| `GET /networks/solana/tokens/{mint}/pools` | Exhaustive per-mint venue scan (stock page) |
| `GET /networks/solana/tokens/multi/{addresses}` | Batch token depth/prices (≤30 addresses per call) |
| `GET /networks/solana/pools/multi/{addresses}` | Batch top-pool venues (home grid) |
| `GET /search/pools?query=…&network=solana` | Venue enrichment across issuers (home grid) |
| `GET /networks/solana/pools/{pool}/ohlcv/hour` | Premium chart series |
| `GET /simple/networks/solana/token_price/{addresses}` | Wallet holding prices |

**Solana JSON-RPC** (public, read-only): `getTokenAccountsByOwner` (SPL Token + Token-2022), `getBalance`.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add COINGECKO_API_KEY for Analyst mode
npm run dev                  # http://localhost:3000
```

Tests and checks:

```bash
npm test          # vitest: Execution Score, premium, market-hours + overnight drift, insights (27 tests)
npm run typecheck
npm run build
```

### Environment

| Variable | Required | Notes |
|---|---|---|
| `COINGECKO_API_KEY` | No | Server-side only. Without it the app runs in public data mode. **Never** prefix with `NEXT_PUBLIC_`. |
| `SOLANA_RPC_URL` | No | Defaults to `https://api.mainnet-beta.solana.com`. |

### Deployment notes

- Set `COINGECKO_API_KEY` as a server-side env var on the host; the key must never appear in client code or committed files (`.gitignore` covers `.env*` except `.env.example`, which ships empty).
- In public mode the first (cold) home load takes ~30s while caches fill under public rate limits; warm loads are ~1–10s. In Analyst mode (500 req/min) cold loads drop to a few seconds. A cache-warm ping to `/api/stocks` every 90s keeps the demo instant in either mode.

## API feedback (draft for the submission)

**What worked well**

- The RWA surface is genuinely well-shaped for this product: `/rwas/markets` gives a clean aggregate (`tokenized_market_data`), and `/rwas/issuers/{id}` returning `tokens[].platforms.solana` made dynamic mint discovery across three issuers trivial — no hard-coded mint list needed.
- On-chain pool data (reserve, 24h volume, transaction counts, buyers/sellers) is exactly the input an execution-quality model needs; the Execution Score's depth/turnover/activity components map 1:1 onto GeckoTerminal fields.
- `detail_platforms` on `/coins/{id}` let us cross-verify mints on screen, which is a nice trust signal for tokenized assets where look-alike mints exist.

**Friction we hit**

- **Analyst gating of `/rwas/{id}/tickers` and `/rwas/{id}/market_chart`:** both return 401 on public/demo keys. For a hackathon whose free tier is Analyst, that's fine once the key arrives — but builders evaluating the RWA endpoints before claiming a key can't prototype the ticker view at all. A small public sample (e.g. top-5 tickers) would help.
- **Public rate limits bite multi-asset dashboards:** GeckoTerminal public (~30 req/min per IP) plus the 30-address cap on `tokens/multi` forced a two-layer design (batch top-pools + search enrichment with pacing and graceful degradation). It works, but cold loads in public mode are slow; the Analyst limits remove the problem entirely.
- **Dust-pool prices:** `token_price` and pool base prices for thin Ondo pools quoted NVDAon at $226 vs a $154 aggregate. We guard against this (deepest-venue price + deviation check), but a liquidity-weighted or outlier-filtered token price option would save every consumer this work.
- **Issuer token naming:** Ondo symbols carry an "on" suffix (NVDAon) while xStocks uses "x" (NVDAx) and Backpack the bare ticker (NVDA) — expected, but a canonical `underlying_symbol` field on issuer tokens would make cross-issuer matching one line instead of a mapping table.

## Project structure

```
src/
  app/
    page.tsx                 home stock grid
    stock/[symbol]/page.tsx  stock detail (verdict, issuers, venues, chart)
    issuers/page.tsx         issuer league
    wallet/                  read-only holdings view
    api/                     stocks, stocks/[symbol], issuers, wallet, health
  components/                PremiumChart (inline SVG), ScoreBadge, UI bits
  lib/
    parity.ts                aggregation core (venues, scoring, premium series, wallet)
    coingecko.ts             CoinGecko client (Pro/public, cache, retries)
    geckoterminal.ts         on-chain client
    solana.ts                JSON-RPC holdings
    score.ts / marketHours.ts / insights.ts  pure, unit-tested logic (score, overnight drift, home insights)
    stocks.ts                11-stock universe + issuer config
docs/screenshots/            UI captures from local verification
```

## Disclaimer

Parity is an analytics tool, not financial advice. Tokenized-stock prices on Solana can deviate from the underlying market, especially outside US market hours — Parity exists to make that deviation visible.
