import { WalletClient } from "./WalletClient";

export const dynamic = "force-dynamic";

export default function WalletPage() {
  return (
    <>
      <section className="hero">
        <div className="hero-meta">
          <span className="badge green">Read-only · Solana mainnet</span>
          <span className="badge">No signing · no wallet connect</span>
        </div>
        <h1>What are your tokenized stocks worth — and where would you trade them best?</h1>
        <p className="lead">
          Paste any Solana address. Parity reads its token accounts on-chain, finds the xStocks and Backpack Securities
          positions, prices them live, and names the best Solana venue for each one right now.
        </p>
      </section>
      <WalletClient />
    </>
  );
}
