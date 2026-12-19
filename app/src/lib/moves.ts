import type { CardLine, scoreSide } from "./prices";

export const attacks = [
  ["Solar Slash", "Meteor Rain", "Phoenix Dive", "Supernova", "Rebirth"],
  ["Golden Rush", "Earthquake", "Iron Horns", "Bull Market", "Golden King"],
  ["Thunder Breath", "Crystal Storm", "Dimensional Rift", "Absolute Zero", "Dragon Ascension"],
  ["Sonic Dash", "BONK!!", "Rocket Mode", "Infinite Combo", "Victory Rush"],
  ["Toxic Splash", "Acid Rain", "Mind Trick", "Mutation", "Meme Overlord"],
  ["Laser Execution", "System Override", "Black Hole", "Omega Protocol", "Game Over"],
  ["Golden Sun", "Plasma Storm", "Diamond Impact", "Meme Apocalypse", "Solar Rocket", "Toxic Lightning", "Triple Synergy",
    "Permafrost", "Thunder Rush", "Plague Bloom", "Golden Quake", "Twilight Spirits"],
  ["Glacial Bite", "Polar Howl", "Icefall", "Blizzard Pack", "Aurora Alpha"],
  ["Stinger Strike", "Pincer Lock", "Venom Volley", "Toxic Spiral", "Scorpion Throne"],
  ["Volt Claws", "Thunder Drum", "Lightning Pounce", "Storm Cage", "Sky Shogun"],
  ["Granite Fist", "Fault Line", "Boulder Barrage", "Seismic Clap", "Mountain King"],
  ["Shadow Coil", "Dusk Fangs", "Hypnotic Gaze", "Eclipse", "Midnight Empress"],
  ["Foxfire", "Mirror Dance", "Spirit Seals", "Nine Tails", "Sakura Festival"],
];
export const NEXUS = 5, COMBO = 6, TRIPLE = 6, VICTORY = 4;

// Convert once at the battle boundary. Shots and their card lines use cinema IDs.
export function cinemaId(fighter: number): number {
  return fighter >= COMBO ? fighter + 1 : fighter;
}

// The original pair indices are stable. Slot 6 previews a sample triple;
// during a battle any three positive cards qualify, regardless of guardian.
export const pairs = [[0,1], [0,2], [1,2], [3,4], [0,3], [2,4]];
export const comboActors = [...pairs, [0,1,2], [7,2], [3,9], [4,8], [10,1], [11,12]];
// Preserve the original musical cue and 2D cut-in where a pairing existed.
// The other pairs borrow a related cue; their 3D effects use both fighter IDs.
export function comboVariant(ids: number[]) {
  if (ids.length === 3) return TRIPLE;
  const existing = pairs.findIndex(pair => pair.every(id => ids.includes(id)));
  if (existing !== -1) return existing;
  const key = Math.min(...ids) * 10 + Math.max(...ids);
  return key === 4 ? 5 : key === 13 ? 4 : key === 14 ? 2 : key === 23 ? 1 : 0;
}
type Team = ReturnType<typeof scoreSide>;

// A shuffled bag for each guardian. Finish all four before starting a new
// cycle, and don't start that cycle with the previous finishing move.
const seen = new Map<number, string>();
export function nextAttack(asset: number) {
  const key = `candle-clash:moves:${asset}`;
  let bag = seen.get(asset) ?? "";
  try { bag ||= localStorage.getItem(key) ?? ""; } catch { /* memory only */ }
  if (!/^[0-3]{0,4}$/.test(bag)) bag = "";
  const choices = ["0","1","2","3"].filter(v => !(bag.length === 4 ? bag.slice(-1) : bag).includes(v));
  const next = choices[Math.floor(Math.random() * choices.length)];
  bag = (bag.length === 4 ? "" : bag) + next;
  seen.set(asset, bag);
  try { localStorage.setItem(key, bag); } catch { /* memory only */ }
  return Number(next);
}

// All comparisons use the displayed, signed card scores in hundredths of a
// point. A losing card cannot become MVP, even when both totals are negative.
export function topCards(lines: CardLine[]) {
  const max = lines.reduce((best, line) => line.damage > best ? line.damage : best, 0n);
  return lines.filter(line => max > 0n && line.damage === max);
}

export function carrySlot(lines: CardLine[]) {
  const positive = lines.reduce((sum, l) => l.damage > 0n ? sum + l.damage : sum, 0n);
  return lines.findIndex(l => l.damage >= 300n && l.damage * 2n > positive);
}

function combination(lines: CardLine[]) {
  if (lines.length === 3 && lines.every(l => l.damage > 0n)) return TRIPLE;
  const strong = lines.filter(l => l.damage >= 200n).map(l => l.card.asset);
  return comboActors.findIndex((pair, i) => i !== TRIPLE && pair.every(a => strong.includes(a)));
}

export type Shot = {
  asset: number; variant: number; cards: CardLine[]; rival: boolean;
  duration: number; comeback?: boolean; synergy?: string; ultimate?: string; previewPair?: [number, number];
};

type Sample = {
  tick: number; left: number; at: number; teams: [Team, Team];
  tactical: boolean; pvp: boolean; boss: boolean;
};

/** One per mounted battle. Uses only samples already seen, never the replay's
 * price array. Wall-clock spacing matters at 4× speed and after a pause. */
export class BattleDirector {
  private prev?: Sample;
  private lastAt = -Infinity;
  private lastTick = -Infinity;
  private shown = [new Set<string>(), new Set<string>()];
  readonly stars = [-1, -1];

  interrupt() {
    this.prev = undefined;
    this.stars.fill(-1);
  }

  observe(sample: Sample, animate: boolean): Shot | undefined {
    const {tick, left, at, teams, tactical, pvp, boss} = sample;
    const prev = this.prev;
    if (prev?.tick === tick) return;
    this.prev = sample;
    if (!prev || tick < prev.tick || tick - prev.tick > 3 || at - prev.at > 3500) {
      this.stars.fill(-1);
      return;
    }
    const combos = teams.map(({lines}, i) => {
      const slot = carrySlot(lines);
      const combo = combination(lines);
      this.stars[i] = slot === carrySlot(prev.teams[i].lines) ? slot : -1;
      return combo === combination(prev.teams[i].lines) ? combo : -1;
    });
    if (!animate || left > 52 || left <= 9 || (tactical && left >= 30 && left <= 36)
      || at - this.lastAt < 4500 || tick - this.lastTick < 9) return;

    const side = teams[0].total > teams[1].total ? 0 : 1;
    const {lines, total} = teams[side];
    const margin = total - teams[1-side].total;
    const shown = this.shown[side];
    if (margin <= 0n || shown.size >= 2) return;
    const rival = side === 1;
    const comeback = prev.teams[side].total < prev.teams[1-side].total;
    const star = lines[this.stars[side]];
    const combo = combos[side];
    let shot: Shot;
    let key: string;
    const spotlight = star && !shown.has(`card:${star.card.asset}`);
    const decisive = spotlight && (star.damage >= margin || comeback);
    if (!decisive && combo >= 0 && !shown.has("combo")) {
      key = "combo";
      const cards = combo === TRIPLE ? lines : comboActors[combo].map(a => lines.find(l => l.card.asset === a && l.damage >= 200n)!);
      shot = {asset: COMBO, variant: combo, cards, duration: 1500, rival};
    } else if (!decisive && rival && !pvp && (boss || shown.size > 0) && !shown.has("nexus") && total >= 500n) {
      key = "nexus";
      shot = {asset: NEXUS, variant: nextAttack(NEXUS), cards: topCards(lines), duration: 1500, rival};
    } else if (spotlight) {
      key = `card:${star.card.asset}`;
      const asset = star.card.asset;
      shot = {asset, variant: nextAttack(asset), cards: [star], duration: decisive && (comeback || star.damage >= 600n) ? 1500 : 1000, rival};
    } else return;
    this.lastAt = at;
    this.lastTick = tick;
    shown.add(key);
    return {...shot, comeback};
  }
}
