import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { dataMode } from "@/lib/coingecko";
import { isUsMarketOpen } from "@/lib/marketHours";

const SITE_TITLE = "Parity — Tokenized-Stock Venue Intelligence on Solana";
const SITE_DESCRIPTION =
  "For any tokenized stock, Parity shows every issuer and every Solana venue side by side: who is cheapest, who is deepest, and who is quietly trading at a premium right now. Data by CoinGecko API.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: "website",
    siteName: "Parity",
    images: [{ url: "/og.png", alt: "Parity — tokenized-stock venue intelligence on Solana, powered by CoinGecko API" }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const mode = dataMode();
  const open = isUsMarketOpen(new Date());
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="logo">
              <span className="logo-mark">P</span> Parity
            </Link>
            <span className={`badge ${open ? "green" : ""}`}>
              <span className="dot" /> {open ? "US market open" : "US market closed · stocks still trade on Solana"}
            </span>
            <span className={`badge ${mode === "public" ? "warn" : "green"}`}>
              <span className="dot" /> {mode === "analyst" ? "CoinGecko Analyst data" : "Public data mode"}
            </span>
            <nav className="nav">
              <Link href="/">Stocks</Link>
              <Link href="/issuers">Issuer league</Link>
              <Link href="/wallet">Wallet view</Link>
            </nav>
          </div>
        </header>
        <main className="shell">{children}</main>
        <footer className="site">
          <div className="shell" style={{ paddingBottom: 0 }}>
            <div className="cols">
              <span>
                <strong style={{ color: "var(--muted)" }}>Data by CoinGecko API</strong> · On-chain pool data via CoinGecko
                on-chain / GeckoTerminal · Solana RPC for read-only wallet view
              </span>
              <span>Parity is read-only analytics. Not financial advice. Verify before you trade.</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
