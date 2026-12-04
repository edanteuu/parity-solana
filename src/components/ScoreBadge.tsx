import type { ScoreBreakdown } from "@/lib/types";

export function scoreClass(total: number): string {
  if (total >= 65) return "high";
  if (total >= 40) return "mid";
  return "low";
}

export function ScoreBadge({ score }: { score: ScoreBreakdown }) {
  return (
    <span className={`score ${scoreClass(score.total)}`} title={`Depth ${score.depth}/40 · Turnover ${score.turnover}/25 · Fairness ${score.fairness}/25 · Activity ${score.activity}/10`}>
      {score.total.toFixed(1)}
      <span className="score-bar" aria-hidden>
        <div style={{ width: `${Math.min(100, Math.max(0, score.total))}%` }} />
      </span>
    </span>
  );
}

export function ScoreFormula() {
  return (
    <div className="formula">
      <div className="f">
        <b>Depth · 40 pts</b>
        <span>Log-scaled pool reserve (USD). Full marks at ≈ $2.5M — size you can actually trade against.</span>
      </div>
      <div className="f">
        <b>Turnover · 25 pts</b>
        <span>24h volume ÷ reserve, capped at 2×. Deep but dead pools score poorly.</span>
      </div>
      <div className="f">
        <b>Fairness · 25 pts</b>
        <span>1 − |premium| ÷ 3%. At parity with the CoinGecko aggregate you keep all 25; at ±3% you keep none.</span>
      </div>
      <div className="f">
        <b>Activity · 10 pts</b>
        <span>Log-scaled 24h transactions. Full marks at ≈ 31,600 tx — proof other traders trust this venue.</span>
      </div>
    </div>
  );
}
