import { useId } from "react";

type Props = { points: { t: number; p: number }[]; t0: number; t1: number; base: number; tone: "up" | "down" | "flat" };

const W = 140;
const H = 40;

/** Price since the duel start; dashed line = start price. */
export function Sparkline({ points, t0, t1, base, tone }: Props) {
  const fill = useId();
  const ps = points.map((x) => x.p).concat(base);
  let lo = Math.min(...ps);
  let hi = Math.max(...ps);
  // Keep tiny moves from filling the whole box: at least ±0.01 % of range.
  const minSpan = Math.max(base * 0.0002, Number.EPSILON);
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const x = (t: number) => 4 + (Math.max(0, Math.min(t, t1) - t0) / Math.max(1, t1 - t0)) * (W - 8);
  const y = (p: number) => H - 5 - ((p - lo) / (hi - lo)) * (H - 10);
  const d = points.map((pt, i) => `${i ? "L" : "M"}${x(pt.t).toFixed(1)},${y(pt.p).toFixed(1)}`).join("");
  const last = points[points.length - 1];
  return (
    <svg className={`battle-spark is-${tone}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".4" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={y(base)} y2={y(base)} stroke="#cad5ff" strokeOpacity=".38" strokeDasharray="3 4" />
      {last && (
        <>
          <path d={`${d}L${x(last.t)},${H}L${x(points[0].t)},${H}Z`} fill={`url(#${fill})`} />
          <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <circle cx={x(last.t)} cy={y(last.p)} r="3.2" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
