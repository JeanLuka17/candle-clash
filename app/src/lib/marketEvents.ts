import { DUEL_DURATION_S } from "./config";
import { moveCbps } from "./prices";
import { impacts } from "./tactics";

export type MarketKind = "bull" | "bear" | "storm" | "freeze" | "reversal";
export type MarketEvent = { kind: MarketKind; warn: number; start: number; end: number };

const labels = {
  bull: ["Bull Rally", "Impulso alcista"],
  bear: ["Bear Strike", "Golpe bajista"],
  storm: ["Volatility Storm", "Tormenta de volatilidad"],
  freeze: ["Market Freeze", "Helada de mercado"],
  reversal: ["Trend Reversal", "Cambio de tendencia"],
};
const descriptions = {
  bull: ["Boost LONG for 10 ⚡", "Potenciar LONG cuesta 10 ⚡"],
  bear: ["Boost SHORT for 10 ⚡", "Potenciar SHORT cuesta 10 ⚡"],
  storm: ["+5 ⚡/s instead of +3", "+5 ⚡/s en vez de +3"],
  freeze: ["Shield or Freeze for 8 ⚡", "Escudo o Congelar por 8 ⚡"],
  reversal: ["Flip for 10 ⚡ even when ahead", "Invierte por 10 ⚡ aunque vayas ganando"],
};
export function marketLabel(kind: MarketKind, es: boolean): string {
  return labels[kind][es ? 1 : 0];
}
export function marketEffect(kind: MarketKind, es: boolean): string {
  return descriptions[kind][es ? 1 : 0];
}

const lookback = 4, notice = 3, duration = 6, cooldown = 8;

// A decision is final at warn. Only read through that tick, including in Pulse
// where the rest of the samples don't exist yet. One unit is 0.01 basis points.
export function marketEvents(prices: bigint[][], frame: number): MarketEvent[] {
  const events: MarketEvent[] = [];
  const latched = new Set<MarketKind>();
  const trends: number[] = [];
  const motion = [0];
  let ready = 0;
  const last = Math.min(frame, prices.length - 1, DUEL_DURATION_S - notice - duration);
  for (let warn = 1; warn <= last; warn++) {
    // Measure the path, not just the net change: a V-shaped reversal can
    // finish exactly where it started without ever being a quiet market.
    motion[warn] = prices[warn].reduce((sum,p,i) =>
      sum + Math.abs(Number(moveCbps(prices[warn-1][i],p))), motion[warn-1]);
    if (warn < lookback) continue;
    const before = prices[warn - lookback];
    const changes = prices[warn].map((p,i) => Number(moveCbps(before[i],p))).sort((a,b) => a-b);
    const trend = trends[warn] = changes[Math.floor(changes.length / 2)];
    const previous = trends[warn - lookback] ?? 0;
    const spread = changes[changes.length - 1] - changes[0];
    const activity = (motion[warn] - motion[warn-lookback]) / (changes.length * lookback);
    // A storm can be disagreement across assets or violent back-and-forth
    // across the entire basket, even if all five assets move together.
    const churn = activity - changes.reduce((sum,x) => sum + Math.abs(x),0) / (changes.length * lookback);

    // Separate entry and release thresholds. A long trend or a quiet tape
    // cannot keep retriggering merely because the global cooldown expired.
    if (trend < 65) latched.delete("bull");
    if (trend > -65) latched.delete("bear");
    if (spread < 360 && churn < 60) latched.delete("storm");
    if (activity > 50) latched.delete("freeze");
    if (previous * trend >= 0 || Math.abs(trend) < 35) latched.delete("reversal");
    if (warn < ready) continue;
    const start = warn + notice, end = start + duration;
    // Reserve the warning interval for one decision at a time.
    if ((warn <= 30 && start > 30) || impacts.some(hit => warn < hit && start > hit - 5)) continue;
    const kind = previous * trend < 0 && Math.abs(previous) >= 75 && Math.abs(trend) >= 75 ? "reversal"
      : spread >= 600 || churn >= 100 ? "storm" : activity <= 24 ? "freeze"
      : trend >= 175 ? "bull" : trend <= -175 ? "bear" : null;
    if (!kind || latched.has(kind)) continue;
    events.push({ kind, warn, start, end });
    latched.add(kind);
    ready = end + cooldown;
  }
  return events;
}
