import type { Move } from "../lib/arcade";

export type Quality = "auto" | "high" | "lite" | "2d";
export function liteGraphics(quality: Quality) {
  return quality === "lite" || (quality === "auto" &&
    (innerWidth < 650 || matchMedia("(hover: none) and (pointer: coarse)").matches ||
      navigator.hardwareConcurrency <= 4));
}
export type BattleView = {
  arena: number;
  ally: number; enemy: number;
  allyRank?: number; enemyRank?: number;
  active: boolean; winner: number;
  tick: number; a: bigint; b: bigint;
  action?: Move; alert?: number; paused?: boolean;
  environment?: string;
};
export type Show = {
  ids: number[]; ranks?: number[]; variant: number; duration: number;
  synergy?: boolean; rival: boolean; arena: number; startedAt: number;
};
export type Portrait = { arena: number; ids: [number]; ranks: [number]; celebrate?: boolean };
export type View = BattleView | Show | Portrait;
