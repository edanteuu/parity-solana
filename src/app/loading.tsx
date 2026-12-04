export default function Loading() {
  return (
    <section className="hero">
      <div className="skeleton" style={{ minHeight: 120, marginBottom: 14 }} />
      <div className="grid stocks">
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>
        Fetching live CoinGecko + Solana pool data…
      </p>
    </section>
  );
}
