import type { PremiumPoint } from "@/lib/types";
import { openIntervals } from "@/lib/marketHours";
import { fmtDateEt } from "@/lib/format";

/**
 * Premium chart as inline SVG: pool premium (%) over time with US market-hours
 * shading. Pure rendering from live points — no chart library, no mock data.
 */
export function PremiumChart({ points, height = 260 }: { points: PremiumPoint[]; height?: number }) {
  const usable = points.filter((p) => p.premium != null && Number.isFinite(p.premium));
  if (usable.length < 2) {
    return (
      <div className="notice">
        Not enough hourly history to draw the premium chart yet. Parity draws it from live pool OHLCV — check back once this
        venue has a few hours of trades.
      </div>
    );
  }

  const width = 960;
  const padL = 58;
  const padR = 14;
  const padT = 14;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const tMin = usable[0].ts;
  const tMax = usable[usable.length - 1].ts;
  const premiums = usable.map((p) => (p.premium as number) * 100);
  let yMin = Math.min(0, ...premiums);
  let yMax = Math.max(0, ...premiums);
  const span = Math.max(0.4, yMax - yMin);
  yMin -= span * 0.15;
  yMax += span * 0.15;

  const x = (ts: number) => padL + ((ts - tMin) / Math.max(1, tMax - tMin)) * innerW;
  const y = (pct: number) => padT + ((yMax - pct) / (yMax - yMin)) * innerH;

  const line = usable.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.ts).toFixed(1)},${y((p.premium as number) * 100).toFixed(1)}`).join(" ");
  const zeroY = y(0);
  const intervals = openIntervals(usable);
  const gridVals = [yMin, (yMin + yMax) / 2, 0, yMax].filter((v, i, a) => a.indexOf(v) === i);
  const last = usable[usable.length - 1];

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Premium chart with US market hours shading" style={{ display: "block" }}>
        {intervals.map(([s, e], i) => (
          <rect key={i} x={x(s)} y={padT} width={Math.max(2, x(e) - x(s))} height={innerH} fill="rgba(95,212,255,0.10)" />
        ))}
        {gridVals.map((v, i) => (
          <g key={i}>
            <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#3d5a8a" : "#1d2b45"} strokeWidth={v === 0 ? 1.4 : 1} strokeDasharray={v === 0 ? "" : "3 4"} />
            <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#93a5c4">
              {v > 0 ? "+" : ""}
              {v.toFixed(1)}%
            </text>
          </g>
        ))}
        <path d={line} fill="none" stroke="#2ee6a8" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx={x(last.ts)} cy={y((last.premium as number) * 100)} r="4" fill="#2ee6a8" />
        <text x={padL} y={height - 8} fontSize="11" fill="#64769a">
          {fmtDateEt(tMin)}
        </text>
        <text x={width - padR} y={height - 8} fontSize="11" fill="#64769a" textAnchor="end">
          {fmtDateEt(tMax)}
        </text>
      </svg>
      <div className="legend">
        <span>
          <span className="sw" style={{ background: "#2ee6a8" }} /> Venue premium vs reference
        </span>
        <span>
          <span className="sw" style={{ background: "rgba(95,212,255,0.35)" }} /> US market open (09:30–16:00 ET)
        </span>
        <span>
          <span className="sw" style={{ background: "#3d5a8a" }} /> Parity (0%)
        </span>
      </div>
    </div>
  );
}
