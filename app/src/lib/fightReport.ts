import { simulate, tactical, type Hand, type Move, type Scenario } from "./arcade";
import type { Duel } from "./game";
import { scoreSide, type CardLine } from "./prices";

export type FightReview = { round: Scenario; hand: Hand; opponent: Hand; moves: Move[] };
export type FightSample = { tick: number; prices: bigint[] };
type Side = ReturnType<typeof scoreSide>;
export type FightFrame = { tick: number; a: Side; b: Side; base: Side };

// Judge the opening call on the raw price, before score truncation, flips or enemy hits.
export function callResult({ start, end, pick }: CardLine) {
  return end === start ? "flat" : (end > start) === (pick.direction > 0) ? "hit" : "miss";
}

export const margin = (frame: FightFrame) => frame.a.total - frame.b.total;
const abs = (n: bigint) => n < 0n ? -n : n;
const sign = (n: bigint) => n === 0n ? 0 : n > 0n ? 1 : -1;

function highlight(frames: FightFrame[], complete: boolean) {
  // The last change of leader (or return to a tie) sticks until the bell.
  // With gaps we can only identify a swing between adjacent observations.
  let index = 0, biggest = 0n;
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].tick - frames[i - 1].tick > 1) continue;
    const before = margin(frames[i - 1]), after = margin(frames[i]);
    if (complete ? sign(before) !== sign(after) : abs(after - before) > biggest) {
      index = i;
      biggest = abs(after - before);
    }
  }
  if (!index) return;
  const frame = frames[index], prev = frames[index - 1];
  let first = index - 1, last = index;
  while (first > 0 && index - first < 4 && frames[first].tick - frames[first - 1].tick <= 1) first--;
  while (last + 1 < frames.length && last - index < 4 && frames[last + 1].tick - frames[last].tick <= 1) last++;

  // Attribute the largest contribution in the direction of the swing. A
  // negative score change for B increases A's lead, and vice versa.
  const swing = margin(frame) - margin(prev);
  const cards = (["a", "b"] as const).flatMap(side => frame[side].lines.map(({ card, damage }, i) => {
    const delta = damage - prev[side].lines[i].damage;
    return { side, asset: card.asset, delta, contribution: side === "a" ? delta : -delta };
  }));
  const driver = cards.reduce((best, card) =>
    (swing > 0n ? card.contribution > best.contribution : card.contribution < best.contribution) ? card : best);
  return { index, first, last, driver, swing, decisive: complete };
}

function classicSamples(duel: Duel, samples: FightSample[]) {
  const rows = new Map([[0, duel.start_price]]);
  for (const { tick, prices } of samples) {
    if (tick > 0 && tick <= duel.duration_s) rows.set(tick, prices);
  }
  return [...rows].sort(([a], [b]) => a - b);
}

export function fightReport(duel: Duel, verified: boolean, review?: FightReview, samples: FightSample[] = []) {
  const { start_price: start, duration_s: end } = duel;
  const hand = review?.hand ?? { cards: duel.cards_a, deck: duel.deck_a };
  const opponent = review?.opponent ?? { cards: duel.cards_b, deck: duel.deck_b };
  const valid = (prices?: bigint[]) => prices?.length === start.length &&
    start.length > 0 && start.every((_, i) => typeof prices[i] === "bigint" && prices[i] > 0n);
  const frames: FightFrame[] = [];
  let accepted: Move[] = [];
  let closing: bigint[] | undefined;
  if (valid(start) && (!review || start.every((p, i) => review.round.prices[0]?.[i] === p))) {
    const rows = review ? review.round.prices.entries() : classicSamples(duel, samples);
    for (const [tick, prices] of rows) {
      if (tick > end || (tick === end && !verified)) break;
      if (!valid(prices)) {
        // Arcade legality and segment boundaries depend on the whole prefix.
        if (review) break;
        continue;
      }
      const base = scoreSide(hand.cards, hand.deck, start, prices);
      const b = scoreSide(opponent.cards, opponent.deck, start, prices);
      const battle = review && simulate(review.round, hand, opponent, tick, review.moves);
      const a = battle?.replay.side ?? base;
      if (tick === end && (a.total !== duel.score_a || b.total !== duel.score_b)) break;
      frames.push({ tick, a, b, base });
      if (tick === end) closing = prices;
      if (battle) accepted = battle.log.accepted;
    }
  }

  const final = !!closing;
  const gaps = frames.some((f, i) => i > 0 && f.tick - frames[i - 1].tick > 1);
  const moment = highlight(frames, final && !gaps);
  const combat = review && tactical(review.round.mode ?? "training");
  const data = { frames, final, gaps, moment, accepted, combat };
  if (!closing) return { ...data, analysis: undefined };
  const endPrices = closing;

  // Replay only casts that actually happened. simulate() rechecks energy,
  // cooldowns, comeback and combo eligibility after each hypothetical edit.
  const compare = (opening: Hand, moves: Move[]) => {
    const alt = review && simulate(review.round, opening, opponent, end, moves);
    const total = alt?.replay.side.total ?? scoreSide(opening.cards, opening.deck, start, endPrices).total;
    return { total, dropped: moves.length - (alt?.log.accepted.length ?? 0) };
  };
  const passive = combat ? compare(hand, []).total : undefined;
  const impacts = accepted.map((move, i) => {
    const { total, dropped } = compare(hand, accepted.filter((_, j) => i !== j));
    return { move, dropped, impact: duel.score_a - total };
  });
  const flips = hand.deck.map((pick, i) => {
    const deck = hand.deck.map((p, j) => i === j ? { ...p, direction: -p.direction } : p);
    const { total, dropped } = compare({ ...hand, deck }, accepted);
    return { asset: hand.cards[i].asset, direction: -pick.direction, dropped, gain: total - duel.score_a };
  });
  return { ...data, analysis: { passive, impacts, flips } };
}

export type Report = ReturnType<typeof fightReport>;
