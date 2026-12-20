import { ASSETS } from "./config";

// Percent of gains added / percent of losses absorbed. The roles belong to
// assets, not to whichever card was tapped first or its cosmetic skin.
type Role = readonly [gain: number, absorb: number];
type Pair = { a: number; b: number; en: string; es: string; left: Role; right: Role };
const pair = (a: number, b: number, en: string, es: string, left: Role, right = left): Pair =>
  ({ a, b, en, es, left, right });

export const synergies = [
  pair(0, 1, "Golden Sun", "Sol dorado", [0, 75], [75, 0]),
  pair(0, 2, "Plasma Storm", "Tormenta de plasma", [100, 0], [0, 50]),
  pair(0, 3, "Solar Rocket", "Cohete solar", [0, 50], [100, 0]),
  pair(0, 4, "Antidote", "Antídoto", [50, 0], [0, 100]),
  pair(1, 2, "Diamond Impact", "Impacto diamante", [75, 0]),
  pair(1, 3, "Gold Rush", "Fiebre dorada", [100, 0], [0, 75]),
  pair(1, 4, "Vault", "Bóveda", [0, 75]),
  pair(2, 3, "Aftershock", "Réplica", [0, 100], [75, 0]),
  pair(2, 4, "Toxic Lightning", "Rayo tóxico", [50, 25]),
  pair(3, 4, "Meme Apocalypse", "Apocalipsis meme", [25, 50]),
];

export const synergy = (a: number, b: number) =>
  synergies.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));

export function synergyName(a: number, b: number, es: boolean): string {
  const p = synergy(a,b);
  return p ? (es ? p.es : p.en) : "";
}

export function synergyEffect(p: Pair, es: boolean): string {
  const describe = ([gain, absorb]: Role) => [
    gain && `${es ? "Ganancias" : "Gains"} +${gain}%`,
    absorb && `${es ? "Pérdidas" : "Losses"} −${absorb}%`,
  ].filter(Boolean).join(" · ");
  return p.left === p.right ? describe(p.left)
    : `${ASSETS[p.a]}: ${describe(p.left)} · ${ASSETS[p.b]}: ${describe(p.right)}`;
}

// Applied once per card to its net movement in the combo window. A flip,
// ultimate or risk cannot reset the cap or multiply the resulting bonus.
export function synergyBonus(p: Pair, asset: number, damage: bigint): bigint {
  const [gain, absorb] = asset === p.a ? p.left : p.right;
  const bonus = (damage >= 0n ? damage * BigInt(gain) : -damage * BigInt(absorb)) / 100n;
  return bonus > 250n ? 250n : bonus;
}
