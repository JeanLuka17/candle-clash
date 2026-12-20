import type { Card, Pick } from "./game";
import type { Move, Rule } from "./arcade";
import { virtualNet } from "./rewards";

export type Mode = Rule | "live";
export type SavedCard = { asset: number; rarity: number; direction: number };
export type Match = {
  id: string;
  mode: Mode;
  at: number;
  a: number;
  b: number;
  deck: SavedCard[];
  damage?: number[];
  moves?: Move[];
  callXP?: number;
  boss?: number;
  challengeDay?: number;
  comeback: boolean;
  sig?: string;
  virtualNet?: number;
  chipNet?: string; // base units; bigint cannot be serialized into localStorage
};
export type Profile = {
  alias: string;
  avatar: number;
  trophies: number[];
  title: number;
  glow: boolean;
  xp: number;
  arcadeNet: number;
  played: number;
  wins: number;
  streak: number;
  best: number;
  stats: { uses: number; hits: number; points: number }[];
  badges: boolean[];
  day: number;
  missions: boolean[];
  history: Match[];
  dailyBest?: { day: number; score: number };
  signedMatches: string[];
  replies: Record<string, string>;
  lastLive?: string;
  decks: SavedCard[][];
};
export const today = () => Math.floor(Date.now() / 86400000);
export const fresh = (): Profile => ({
  alias: "", avatar: -1, trophies: [], title: -1, glow: false, xp: 0, arcadeNet: 0, played: 0, wins: 0, streak: 0, best: 0,
  stats: Array.from({ length: 5 }, () => ({ uses: 0, hits: 0, points: 0 })),
  badges: Array(6).fill(false), day: today(), missions: Array(4).fill(false), history: [], signedMatches: [], replies: {}, decks: [],
});

export const snapshotDeck = (cards: Card[], deck: Pick[]) => deck.map(({ direction }, i) => ({
  asset: cards[i].asset, rarity: cards[i].rarity, direction,
}));

// Sales compact the collection. Never reuse a stored index or pick a copy twice.
export function restoreDeck(saved: SavedCard[], cards: Card[]) {
  const used = new Set<number>();
  return saved.flatMap(({ asset, rarity, direction }) => {
    const idx = cards.findIndex((c, i) => !used.has(i) && c.asset === asset && c.rarity === rarity);
    if (idx < 0 || Math.abs(direction) !== 1) return [];
    used.add(idx);
    return [{ card_idx: idx, direction }];
  });
}

export function collect(p: Profile, cards: Card[]) {
  if (p.badges[5] || new Set(cards.map(c => c.asset)).size < 5) return p;
  return { ...p, badges: p.badges.map((v, i) => v || i === 5) };
}

export function record(p: Profile, m: Match): Profile {
  if (m.mode === "lesson") return p;
  const previous = p.history.find(h => h.id === m.id);
  if (previous?.damage || (previous && !m.damage)) return p;
  // Signed links can be reopened even after eviction from recent matches.
  if (!previous && (p.lastLive === m.id || (m.mode === "pvp" && p.signedMatches.includes(m.id)))) return p;
  // A live result may arrive before its exact price log. Enrich it once.
  if (previous) m = { ...previous, damage: m.damage, sig: m.sig };
  else if (m.mode !== "live") m = { ...m, virtualNet: virtualNet(m.mode, m.a > m.b ? 1 : m.a < m.b ? 2 : 0) };
  const win = m.a > m.b;
  const streak = previous ? p.streak : win ? p.streak + 1 : 0;
  const shorts = m.deck.filter(c => c.direction < 0).length;
  const perfect = !!m.damage?.every(d => d > 0);
  const feats = [win, streak >= 5, perfect, m.comeback && win, shorts === 3 && win, false];
  const day = today();
  const goals = [win && shorts > 0, perfect, new Set(m.deck.map(c => c.asset)).size === 3, win && m.comeback];
  const prior = p.day === day ? p.missions : fresh().missions;
  const missions = prior.map((v, i) => v || (Math.floor(m.at / 86400000) === day && goals[i]));
  const bonus = missions.filter((v, i) => v && !prior[i]).length * 40;
  const stats = p.stats.map(s => ({...s}));
  m.damage?.forEach((d, i) => {
    const s = stats[m.deck[i].asset];
    s.uses++;
    if (d > 0) s.hits++;
    s.points += d;
  });
  return {
    ...p, day, missions, stats, streak, best: Math.max(streak, p.best),
    trophies: win && m.mode === "boss" && m.boss && m.boss >= 6 && m.boss <= 11
      ? [...new Set([...p.trophies, m.boss])] : p.trophies,
    played: p.played + (previous ? 0 : 1), wins: p.wins + (!previous && win ? 1 : 0),
    arcadeNet: p.arcadeNet + (previous || m.mode === "live" ? 0 : m.virtualNet ?? 0),
    xp: p.xp + (previous ? 0 : (win ? 50 : 20) + (m.mode==="live" ? m.callXP ?? 0 : 0)) + bonus,
    badges: p.badges.map((v, i) => v || feats[i]),
    lastLive: m.mode === "live" && !previous ? m.id : p.lastLive,
    signedMatches: m.mode === "pvp" && !previous ? [...p.signedMatches, m.id] : p.signedMatches,
    dailyBest: m.challengeDay === day && (p.dailyBest?.day !== day || m.a > p.dailyBest.score)
      ? {day, score:m.a} : p.dailyBest,
    history: previous ? p.history.map(h => h.id === m.id ? m : h) : [m, ...p.history].slice(0, 50),
  };
}
