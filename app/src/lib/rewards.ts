import type { Rule } from "./arcade";
import { fmtUsdc } from "./config";
import { numLocale } from "./i18n";

// Local simulation only. These are whole fictional dollars, never token units.
// Publish the terms before play; a bigger winning margin doesn't change them.
export const arcadeValue: Record<Rule, number> = {
  lesson: 0, training: 100, pulse: 100, pvp: 100,
  daily: 150, draft: 150, survival: 200, boss: 250,
};
export const virtualNet = (mode: Rule, winner: number) =>
  winner === 1 ? arcadeValue[mode] : winner === 2 ? -arcadeValue[mode] : 0;

const sign = (n: bigint | number) => n < 0 ? "−" : n > 0 ? "+" : "";
export const virtualDollars = (dollars: number) => sign(dollars) + "$" +
  Math.abs(dollars).toLocaleString(numLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Mirrors duel::resolve. Use the official winner, even if the final price
// log hasn't arrived. Refunds (including claimable stakes) have zero net.
export const chipNet = (stake: bigint, winner: number) =>
  winner === 1 ? stake : winner === 2 ? -stake : 0n;
export const signedChips = (net: bigint) => sign(net) + fmtUsdc(net < 0n ? -net : net);
