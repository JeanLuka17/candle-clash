type Props = { points: { t: number; p: number }[]; t0: number; t1: number; base: number; tone: "up" | "down" | "flat" };

const W = 140;
const H = 40;

/** Price since the duel start; dashed line = start price. */
export function Sparkline({ points, t0, t1, base, tone }: Props) {
  if (points.length === 0) return <svg className="spark" viewBox={`0 0 ${W} ${H}`} />;
  const ps = points.map((x) => x.p).concat(base);
  let lo = Math.min(...ps);
  let hi = Math.max(...ps);
  // Keep tiny moves from filling the whole box: at least ±0.01 % of range.
  const minSpan = base * 0.0002;
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const x = (t: number) => ((Math.min(t, t1) - t0) / (t1 - t0)) * W;
  const y = (p: number) => H - 3 - ((p - lo) / (hi - lo)) * (H - 6);
  const d = points.map((pt, i) => `${i ? "L" : "M"}${x(pt.t).toFixed(1)},${y(pt.p).toFixed(1)}`).join("");
  const last = points[points.length - 1];
  return (
    <svg className={`spark spark--${tone}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <line x1="0" x2={W} y1={y(base)} y2={y(base)} className="spark__base" />
      <path d={`${d}L${x(last.t).toFixed(1)},${H}L0,${H}Z`} className="spark__area" />
      <path d={d} className="spark__line" />
      <circle cx={x(last.t)} cy={y(last.p)} r="2.5" className="spark__dot" />
    </svg>
  );
}
