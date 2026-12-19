import { PublicKey } from "@solana/web3.js";
import capture from "../data/arcade.json";
import { DUEL_DURATION_S, DUEL_RESOLVED, DUEL_RUNNING, powerBps } from "./config";
import type { Card, Duel, Pick } from "./game";
import { marketEvents, type MarketEvent } from "./marketEvents";
import { cardDamage, scoreSide, toNumber } from "./prices";
import { synergy, synergyBonus } from "./synergies";
import { attackPenalty, combatLog, comboRules, effect } from "./tactics";

export type Rule = "lesson" | "training" | "pulse" | "daily" | "survival" | "draft" | "boss" | "pvp";
export type Move = {
  kind: "turn" | "power" | "shield" | "boost" | "freeze" | "counter" | "ultimate" | "combo" | "risk" | "guard" | "invert";
  index: number;
  frame: number;
  locked: number;
  fighter?: number;
  partner?: number; // Other hand slot for a pair combo; omitted for a team combo.
};
export type Hand = { cards: Card[]; deck: Pick[] };
export const card = (asset: number, rarity = 0): Card => ({ asset, rarity, power_bps: powerBps({asset, rarity}) });
export const tactical = (mode: Rule) => ["training", "pulse", "daily", "survival", "draft", "boss"].includes(mode);

// A round always includes 30 seconds of prior observations to inform the picks.
// Exclude gaps in the oracle capture; never fill in prices or leak future ticks.
const windows = capture.map((_, i) => i).filter(i =>
  i >= 30 && i + DUEL_DURATION_S < capture.length &&
  capture.slice(i - 30, i + DUEL_DURATION_S + 1).every(([ts], n) => ts === capture[i][0] - 30 + n)
);

export function scenario(mode: Rule, seed: number, stage = 1) {
  let state = (seed ^ Math.imul(stage, 0x9e3779b9)) >>> 0;
  const roll = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * limit);
  };
  function shuffled() {
    const assets = [0, 1, 2, 3, 4];
    for (let i = 4; i > 0; i--) {
      const j = roll(i + 1);
      [assets[i], assets[j]] = [assets[j], assets[i]];
    }
    return assets;
  }
  const lesson = mode === "lesson";
  // Step by 283 (coprime to the 1,326 usable windows) rather than using
  // neighboring PRNG seeds, which can yield the same minute on adjacent days.
  const index = lesson ? 481 : mode === "daily" ? windows[(seed * 283) % windows.length] : windows[roll(windows.length)];
  const raw = (row: number[]) => row.slice(1).map(BigInt);
  const prices = capture.slice(index, index + DUEL_DURATION_S + 1).map(raw);
  const start = capture[index][0];
  const past = capture.slice(index - 30, index + 1).map(raw);
  const history = prices[0].map((_, a) => prices.map((row, i) => ({ t: start + i, p: toNumber(row[a], a) })));
  const pool = lesson ? [0, 1, 2].map(a => card(a))
    : mode === "draft" ? [...shuffled(), roll(5)].map(a => card(a, roll(4)))
    : mode === "daily" ? shuffled().map(a => card(a, roll(3)))
    : [0, 1, 2, 3, 4].map(a => card(a));
  const ranks = [[0,0,0], [1,0,0], [1,1,1], [2,2,2], [3,3,3]];
  const cards = (lesson ? [3, 4, 1] : shuffled().slice(0, 3)).map((a,i) =>
    card(a, mode === "boss" ? 3 : mode === "survival" ? ranks[stage - 1][i] : 0));
  const deck = cards.map((_, card_idx) => ({
    card_idx, direction: lesson ? [1, 1, -1][card_idx] : roll(2) ? 1 : -1,
  }));
  return { mode, start, prices, past, history, pool, bot: { cards, deck }, day: mode === "daily" ? seed : undefined };
}
export type Scenario = Omit<ReturnType<typeof scenario>, "mode"> & { mode?: Rule; market?: boolean };

/** Only a change in a card's own modifiers or direction splits its price path.
 * Recompute points from prices, not the UI's `locked` snapshot: the same casts
 * must also work for the post-match analysis with a different opening pick. */
function scoreActions(hand: Hand, prices: bigint[][], frame: number, moves: Move[], enemyHits = true) {
  const score = scoreSide(hand.cards, hand.deck, prices[0], prices[frame]);
  if (!moves.length && !enemyHits) return score;
  const casts = moves.filter(m => m.partner === undefined).map(m => {
    const asset = hand.cards[m.index].asset;
    const skill = effect(m.kind, asset);
    return { ...skill, index: m.index, from: m.frame, until: Math.min(frame, m.frame + (skill.seconds ?? DUEL_DURATION_S)) };
  });
  for (const [i, line] of score.lines.entries()) {
    const actions = casts.filter(c => c.team || c.index === i);
    const links = moves.flatMap(m => {
      if (m.partner === undefined || (m.index !== i && m.partner !== i)) return [];
      const pair = synergy(hand.cards[m.index].asset,hand.cards[m.partner].asset)!;
      return [{ pair, from: m.frame, until: m.frame + comboRules.seconds, net: 0n }];
    });
    if (!actions.length && !links.length) continue;
    const cuts = new Set([frame]);
    line.damage = 0n;
    for (const action of actions) {
      if (action.modify || action.reverse) cuts.add(action.from);
      if (action.modify) cuts.add(action.until);
      if (action.award) line.damage += action.award(BigInt(action.until - action.from));
    }
    function damageBetween(start: number, end: number) {
      const { card, pick } = line;
      let damage = cardDamage(card, pick, prices[start][card.asset], prices[end][card.asset]);
      for (const action of actions) {
        if (action.modify && action.from <= start && start < action.until) damage = action.modify(damage);
      }
      return damage;
    }
    let start = 0;
    for (const end of [...cuts].sort((a, b) => a - b)) {
      line.damage += damageBetween(start,end);
      // Measure only the overlap, without splitting the underlying score path.
      // In particular a link can't reset shields, poison or rounding.
      for (const link of links) {
        const a = Math.max(start,link.from), b = Math.min(end,link.until);
        if (a < b) link.net += damageBetween(a,b);
      }
      for (const action of actions) if (action.reverse && action.from === end) {
        line.pick = { ...line.pick, direction: -line.pick.direction };
      }
      start = end;
    }
    for (const link of links) line.damage += synergyBonus(link.pair,line.card.asset,link.net);
  }
  // Rotate the target so all damage, including enemy strikes, is visible in the breakdown.
  if (enemyHits) attackPenalty(frame, moves).forEach((damage, i) => { score.lines[i % score.lines.length].damage += damage; });
  score.total = score.lines.reduce((sum, l) => sum + l.damage, 0n);
  return score;
}

function playable(hand: Hand, prices: bigint[][], frame: number, moves: Move[], opponent?: Hand, events?: MarketEvent[]) {
  // The hand owns the fighter identity. Ignore overrides from older replays.
  const bound = moves.map(m => {
    const fighter = hand.cards[m.index]?.asset;
    return m.fighter === fighter ? m : { ...m, fighter };
  });
  return combatLog(frame, bound, hand.cards.length, (m, prior, market) => {
    if (m.kind === "combo" && m.partner === undefined) {
      return scoreActions(hand, prices, m.frame, prior).lines.filter(l => l.damage > 0n).length >= 2;
    }
    if (m.kind === "invert" && market !== "reversal" && opponent) {
      return scoreActions(hand, prices, m.frame, prior).total <
        scoreSide(opponent.cards, opponent.deck, prices[0], prices[m.frame]).total;
    }
    return true;
  }, opponent ? (n,prior) => scoreSide(opponent.cards,opponent.deck,prices[0],prices[n]).total -
    scoreActions(hand,prices,n,prior).total >= 500n : undefined, hand, events);
}

export function tacticalScore(hand: Hand, prices: bigint[][], frame: number, moves: Move[]) {
  // The original standalone segment API also accepts off-clock turns, including
  // a turn on top of an existing power. Live Arcade input always uses playable().
  const past = moves.filter(m => Number.isInteger(m.frame) && m.frame <= frame && m.frame >= 0 && hand.cards[m.index]);
  const legacy = past.every(m => m.fighter === undefined && m.partner === undefined && (m.kind === "turn" || m.kind === "power"))
    && past.some(m => m.kind === "turn" && m.frame !== 30);
  return scoreActions(hand, prices, frame, legacy ? past : playable(hand, prices, frame, past).accepted, false);
}

export function simulate(round: Scenario, hand: Hand, opponent: Hand, frame: number, moves: Move[]) {
  const { prices, history, start } = round;
  const done = frame === DUEL_DURATION_S;
  const combat = tactical(round.mode ?? "training");
  const events = combat && round.market ? marketEvents(prices,frame) : [];
  const log = combat ? playable(hand, prices, frame, moves, opponent, events) : combatLog(frame,[],hand.cards.length);
  const {accepted} = log;
  const side = scoreActions(hand, prices, frame, accepted, combat);
  const other = scoreSide(opponent.cards, opponent.deck, prices[0], prices[frame]);
  const duel: Duel = {
    cards_a: hand.cards, deck_a: side.lines.map(l => l.pick), cards_b: opponent.cards, deck_b: opponent.deck,
    player_a: PublicKey.default, crank: PublicKey.default, request_id: BigInt(start),
    start_ts: start, start_price: prices[0], duration_s: DUEL_DURATION_S, stake: 0n,
    status: done ? DUEL_RESOLVED : DUEL_RUNNING,
    score_a: done ? side.total : 0n, score_b: done ? other.total : 0n,
    winner: !done || side.total === other.total ? 0 : side.total > other.total ? 1 : 2,
  };
  // The first lesson compares BTC calls directly. In tactical play the fight
  // report revalidates every subsequent cast for each counterfactual instead.
  const alternatives = done && !combat ? hand.deck.map((_, i) =>
    side.total - 2n * side.lines[i].damage) : undefined;
  return {
    duel, now: start + frame, log, trailing:side.total < other.total,
    replay: { side, alternatives, events, prices: prices[frame], history: history.map(h => h.slice(0, frame + 1)) },
  };
}
