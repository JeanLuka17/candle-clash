import type { Move } from "./arcade";
import { DECK_SIZE, DUEL_DURATION_S } from "./config";

export type Skill = Move["kind"];

const costs: Record<Skill, number> = {
  turn: 0, power: 20, shield: 15, boost: 25, freeze: 15, counter: 20,
  ultimate: 65, combo: 35, risk: 0, guard: 0, invert: 20,
};
const cooldown: Record<Skill, number> = {
  turn: 60, power: 60, shield: 10, boost: 10, freeze: 9, counter: 10,
  ultimate: 60, combo: 12, risk: 60, guard: 60, invert: 12,
};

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
    team: true, seconds: 6, modify: d => d > 0n ? d * 3n / 2n : d },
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

function available(kind: Skill, frame: number, moves: Move[], energy: number) {
  if (frame < 0 || frame >= DUEL_DURATION_S || energy < costs[kind]) return false;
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
  eligible?: (move: Move, prior: Move[]) => boolean,
  behind?: (time:number, prior:Move[]) => boolean) {
  const accepted: Move[] = [];
  let energy = 30, last = 0, rally = -1;
  // A single comeback charge, checked at five-second boundaries before that
  // tick's input. Only accepted earlier casts and prices up to t are visible.
  function recharge(t: number) {
    if (behind && rally < 0) {
      for (let n = last + 5 - last % 5; n <= t && n < DUEL_DURATION_S; n+=5) {
        if (behind(n,accepted)) { rally = n; energy += 15; break; }
      }
    }
    energy = Math.min(100, energy + 3 * (t - last));
    last = t;
  }
  const ordered = moves.filter(m => Number.isInteger(m.frame) && m.frame >= 0 && m.frame <= frame &&
    Number.isInteger(m.index) && m.index >= 0 && m.index < slots && Object.prototype.hasOwnProperty.call(costs, m.kind))
    .sort((a, b) => a.frame - b.frame);
  for (const m of ordered) {
    recharge(m.frame);
    if (!available(m.kind, m.frame, accepted, energy) || (eligible && !eligible(m, accepted))) continue;
    energy -= costs[m.kind];
    accepted.push(m);
  }
  recharge(frame);
  return { accepted, energy, rally };
}

export function tactics(frame: number, moves: Move[], scores: bigint[], trailing: boolean,
  log = combatLog(frame, moves, scores.length || DECK_SIZE)) {
  const { accepted, energy, rally } = log;
  const seconds = warning(frame, accepted);
  const ready = {} as Record<Skill, boolean>;
  for (const kind of Object.keys(costs) as Skill[]) ready[kind] = available(kind, frame, accepted, energy);
  ready.combo &&= scores.filter(s => s > 0n).length >= 2;
  ready.invert &&= trailing;
  const active = accepted.filter(m => frame < Math.min(DUEL_DURATION_S,
    m.frame + (effect(m.kind, m.fighter ?? 0).seconds ?? DUEL_DURATION_S))).map(m => m.kind);
  const wait = (kind:Skill) => Math.max(0,...accepted.map(m => m.kind === kind ? m.frame + cooldown[kind] - frame : 0));
  return { energy, costs: { ...costs }, ready, attack: seconds > 0, seconds, active, wait, rally };
}
