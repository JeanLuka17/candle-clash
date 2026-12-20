import type { Hand, Move } from "./arcade";
import { DECK_SIZE, DUEL_DURATION_S } from "./config";
import type { MarketEvent, MarketKind } from "./marketEvents";
import { synergy } from "./synergies";

export type Skill = Move["kind"];
export const comboRules = { cost: 35, seconds: 6, cooldown: 12 };

const costs: Record<Skill, number> = {
  turn: 0, power: 20, shield: 15, boost: 25, freeze: 15, counter: 20,
  ultimate: 45, combo: comboRules.cost, risk: 0, guard: 0, invert: 20,
};
const cooldown: Record<Skill, number> = {
  turn: 60, power: 60, shield: 10, boost: 10, freeze: 9, counter: 10,
  ultimate: 60, combo: comboRules.cooldown, risk: 60, guard: 60, invert: 12,
};

function skillCosts(market?: MarketKind, direction?: number) {
  const current = { ...costs };
  if ((market === "bull" && direction === 1) || (market === "bear" && direction === -1)) current.boost = 10;
  if (market === "freeze") current.shield = current.freeze = 8;
  if (market === "reversal") current.invert = 10;
  return current;
}

// A modifier acts on a price segment. Awards are counted once per cast, never
// once per segment (a turn in the middle of a poison effect must not reset it).
type Effect = {
  en: string;
  es: string;
  seconds?: number;
  team?: boolean;
  reverse?: boolean;
  modify?: (damage: bigint) => bigint;
  award?: (elapsed: bigint) => bigint;
};
const protect = (d: bigint) => d < 0n ? 0n : d;
const doubleGains = (d: bigint) => d > 0n ? d * 2n : d;
const powers: Effect[] = [
  { en: "Halve losses", es: "Pérdidas a la mitad", modify: d => d < 0n ? d / 2n : d },
  { en: "Gains ×1.5", es: "Ganancias ×1,5", modify: d => d > 0n ? d * 3n / 2n : d },
  { en: "Reverse direction", es: "Invierte la dirección", reverse: true },
  { en: "Gains and losses ×2", es: "Ganancias y pérdidas ×2", modify: d => d * 2n },
  { en: "Block 5 pts of loss per segment", es: "Absorbe 5 pts de pérdida por tramo",
    modify: d => d < -500n ? d + 500n : protect(d) },
];
const ultimates: Effect[] = [
  // SOL, BTC, ETH, BONK, PEPE
  { en: "Rebirth: +1.5 pts and turn half of losses into gains", es: "Renace: +1,5 pts y convierte media pérdida en ganancia",
    award: () => 150n, modify: d => d < 0n ? -d / 2n : d },
  { en: "Gold rush: gains ×3", es: "Fiebre de oro: ganancias ×3", modify: d => d > 0n ? d * 3n : d },
  { en: "Mirror: score in either direction", es: "Espejo: suma en ambas direcciones", modify: d => d < 0n ? -d : d },
  { en: "Rocket: gains ×4, losses ×2", es: "Cohete: ganancias ×4, pérdidas ×2", modify: d => d > 0n ? d * 4n : d * 2n },
  { en: "Venom: +0.5 pts/s", es: "Veneno: +0,5 pts/s", award: t => t * 50n },
];
const effects: Record<Exclude<Skill, "power" | "ultimate">, Effect> = {
  turn: { en: "Free reversal at 30s", es: "Giro gratis en el segundo 30", reverse: true, seconds: 0 },
  invert: { en: "Reverse one card while behind", es: "Invierte una carta si vas perdiendo", reverse: true, seconds: 0 },
  shield: { en: "Block losses and the incoming −1.5 pt hit", es: "Bloquea pérdidas y el ataque de −1,5 pts",
    seconds: 6, modify: protect },
  boost: { en: "Double gains", es: "Duplica las ganancias", seconds: 6, modify: doubleGains },
  freeze: { en: "Lock this card’s score", es: "Congela los puntos de esta carta", seconds: 5, modify: () => 0n },
  counter: { en: "Parry −1.5 pts and strike for +1.5", es: "Evita −1,5 pts y devuelve +1,5", seconds: 0, award: () => 150n },
  combo: { en: "2 positive cards: team gains ×1.5", es: "2 cartas positivas: ganancias del equipo ×1,5",
    team: true, seconds: comboRules.seconds, modify: d => d > 0n ? d * 3n / 2n : d },
  risk: { en: "Double team gains and losses to the end", es: "Duplica ganancias y pérdidas del equipo hasta el final",
    team: true, modify: d => d * 2n },
  guard: { en: "Halve team gains and losses to the end", es: "Reduce a la mitad ganancias y pérdidas del equipo hasta el final",
    team: true, modify: d => d / 2n },
};

// Both abilities belong to the card's asset, independent of appearance.
export function effect(skill: Skill, fighter: number): Effect {
  if (skill === "power") return powers[fighter] ?? { en: "Use the card’s power once", es: "Usa el poder de la carta una vez" };
  if (skill === "ultimate") return { seconds: 8, ...(ultimates[fighter] ?? ultimates[0]) };
  return effects[skill];
}

export function describe(skill: Skill, fighter: number, es: boolean): string {
  const e = effect(skill, fighter);
  return (es ? e.es : e.en) + (e.seconds ? ` · ${e.seconds} s` : "");
}

export function ultimateName(asset: number, es: boolean) {
  const move = effect("ultimate",asset);
  return (es ? move.es : move.en).split(": ")[0];
}

// Telegraphs include the last playable second; impacts settle on the next tick.
export const impacts = [17, 37, 49];
function defended(hit: number, moves: Move[]) {
  return moves.some(m => m.frame < hit && (
    (m.kind === "counter" && m.frame >= hit - 5) ||
    (m.kind === "shield" && m.frame + effects.shield.seconds! > hit - 5)
  ));
}

export function attackPenalty(frame: number, moves: Move[]) {
  return impacts.map(hit => hit <= frame && !defended(hit, moves) ? -150n : 0n);
}

function warning(frame: number, moves: Move[]) {
  const hit = impacts.find(t => frame >= t - 5 && frame < t);
  return hit && !defended(hit, moves) ? hit - frame : 0;
}

function available(kind: Skill, frame: number, moves: Move[], energy: number, cost: number) {
  if (frame < 0 || frame >= DUEL_DURATION_S || energy < cost) return false;
  if (moves.some(m => m.frame === frame || (m.kind === kind && frame - m.frame < cooldown[kind]))) return false;
  if (kind === "turn") return frame === 30;
  if (kind === "counter") return warning(frame, moves) > 0;
  if (kind === "risk" || kind === "guard") {
    return frame >= DUEL_DURATION_S - 10 && !moves.some(m => m.kind === "risk" || m.kind === "guard");
  }
  return true;
}

// Replay in stable order, capping regeneration *before* each spend. The scorer
// can also check combo and comeback conditions at the original cast time.
export function combatLog(frame: number, moves: Move[], slots: number,
  eligible?: (move: Move, prior: Move[], market?: MarketKind) => boolean,
  behind?: (time:number, prior:Move[]) => boolean,
  hand?: Hand, events: MarketEvent[] = []) {
  const accepted: Move[] = [];
  const directions = hand?.deck.map(p => p.direction) ?? [];
  const marketAt = (tick: number) => events.find(e => e.start <= tick && tick < e.end)?.kind;
  let energy = 30, last = 0, rally = -1;
  // A single comeback charge, checked at five-second boundaries before that
  // tick's input. Only accepted earlier casts and prices up to t are visible.
  function recharge(t: number) {
    if (behind && rally < 0) {
      for (let n = last + 5 - last % 5; n <= t && n < DUEL_DURATION_S; n+=5) {
        if (behind(n,accepted)) { rally = n; energy += 15; break; }
      }
    }
    // Integrate only the overlap of [last,t) with each storm, even if there
    // were no inputs during it. The extra charge arrives after each full tick.
    for (const e of events) if (e.kind === "storm") {
      energy += 2 * Math.max(0, Math.min(e.end,t) - Math.max(e.start,last));
    }
    energy = Math.min(100, energy + 3 * (t - last));
    last = t;
  }
  const ordered = moves.filter(m => Number.isInteger(m.frame) && m.frame >= 0 && m.frame <= frame &&
    Number.isInteger(m.index) && m.index >= 0 && m.index < slots && Object.prototype.hasOwnProperty.call(costs, m.kind))
    .sort((a, b) => a.frame - b.frame);
  for (const m of ordered) {
    if (m.partner !== undefined && (m.kind !== "combo" || !Number.isInteger(m.partner) ||
      m.partner < 0 || m.partner >= slots || !hand || !synergy(hand.cards[m.index].asset,hand.cards[m.partner].asset))) continue;
    recharge(m.frame);
    const market = marketAt(m.frame);
    const cost = skillCosts(market,directions[m.index])[m.kind];
    if (!available(m.kind, m.frame, accepted, energy, cost)) continue;
    if (eligible && !eligible(m,accepted,market)) continue;
    energy -= cost;
    if (hand && effect(m.kind,hand.cards[m.index].asset).reverse) directions[m.index] *= -1;
    accepted.push(m);
  }
  recharge(frame);
  return { accepted, energy, rally, directions, market: marketAt(frame) };
}

export function tactics(frame: number, moves: Move[], scores: bigint[], trailing: boolean,
  log = combatLog(frame, moves, scores.length || DECK_SIZE), slot = 0) {
  const { accepted, energy, rally, market } = log;
  const current = skillCosts(market,log.directions[slot]);
  const seconds = warning(frame, accepted);
  const ready = {} as Record<Skill, boolean>;
  for (const kind of Object.keys(costs) as Skill[]) ready[kind] = available(kind, frame, accepted, energy, current[kind]);
  const pairReady = ready.combo;
  ready.combo &&= scores.filter(s => s > 0n).length >= 2;
  ready.invert &&= trailing || market === "reversal";
  const active = accepted.filter(m => frame < Math.min(DUEL_DURATION_S,
    m.frame + (effect(m.kind, m.fighter ?? 0).seconds ?? DUEL_DURATION_S))).map(m => m.kind);
  const wait = (kind:Skill) => Math.max(0,...accepted.map(m => m.kind === kind ? m.frame + cooldown[kind] - frame : 0));
  return { energy, costs: current, ready, pairReady, market, attack: seconds > 0, seconds, active, wait, rally };
}
