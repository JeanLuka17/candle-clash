// Live oracle prices on the ER, compact formatting, and the duel score math
// mirrored from programs/candle-clash/src/duel.rs (integer, truncating toward 0).
import { er } from "./chain";
import { FEEDS, powerBps } from "./config";
import { numLocale } from "./i18n";
import { ARENA, type Card, type Duel, type Pick } from "./game";

/** Real exponents from pyth_lazer_list.json (the account's own field is not reliable). */
export const EXPONENTS = [-8, -8, -8, -10, -10];
/** Plausible raw prices [min, max]; mirrors PRICE_BANDS in oracle.rs. */
const PRICE_BANDS = [
  [600_000_000n, 59_900_000_000n],
  [500_000_000_000n, 49_900_000_000_000n],
  [15_000_000_000n, 1_490_000_000_000n],
  [2_000n, 199_000n],
  [4_000n, 399_000n],
];
export const MAX_QUOTE_AGE_S = 10;

/**
 * PriceUpdateV2 layout: 8 discriminator, 32 write_authority, VerificationLevel
 * (borsh enum: 1 byte tag, +1 byte num_signatures if Partial), then the
 * message: feed_id 32, price i64, conf u64, exponent i32, publish_time i64.
 */
function decodeFeed(data: Buffer): { price: bigint; publishTime: number } {
  const msg = 40 + (data[40] === 0 ? 2 : 1);
  return {
    price: data.readBigInt64LE(msg + 32),
    publishTime: Number(data.readBigInt64LE(msg + 32 + 8 + 8 + 4)),
  };
}

/** Raw prices in asset order, read from the ER in one request. */
export async function fetchPrices(): Promise<{ prices: bigint[]; publishTime: number }> {
  const infos = await er.getMultipleAccountsInfo(FEEDS, "confirmed");
  const feeds = infos.map((i, k) => {
    if (!i) throw new Error(`feed ${k} not found on the ER`);
    const feed = decodeFeed(i.data);
    const [min, max] = PRICE_BANDS[k];
    if (feed.price < min || feed.price > max || Math.abs(Date.now() / 1000 - feed.publishTime) > MAX_QUOTE_AGE_S)
      throw new Error(`feed ${k} is stale or invalid`);
    return feed;
  });
  return { prices: feeds.map((f) => f.price), publishTime: Math.min(...feeds.map((f) => f.publishTime)) };
}

export const toNumber = (raw: bigint, asset: number) => Number(raw) * 10 ** EXPONENTS[asset];

const SUB = "₀₁₂₃₄₅₆₇₈₉";
/**
 * 45,449.37 / 55.3900 / 0.03483 / 0.0₅18113 in English, with a decimal comma in
 * Spanish (BONK, PEPE: the subscript counts the
 * zeros after the decimal point).
 *
 * Tiny prices show every digit of the raw feed integer, so any two different
 * on-chain prices print differently: BONK's raw price is ~18 000 (1 tick ≈ 0,55
 * bps) and a 4-digit mantissa made start 18113 and end 18116 look identical.
 */
export function fmtPrice(raw: bigint, asset: number): string {
  const v = toNumber(raw, asset);
  if (v >= 1000) return v.toLocaleString(numLocale(), { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  if (v >= 1) return v.toLocaleString(numLocale(), { maximumFractionDigits: 4, minimumFractionDigits: 4 });
  if (v >= 0.001 || raw <= 0n) return v.toLocaleString(numLocale(), { maximumSignificantDigits: 4 });
  const digits = raw.toString(); // value = raw × 10^exp, exp < 0
  const zeros = -EXPONENTS[asset] - digits.length;
  const sub = String(zeros)
    .split("")
    .map((d) => SUB[Number(d)])
    .join("");
  const point = numLocale() === "es" ? "," : ".";
  return `0${point}0${sub}${digits}`;
}

const BPS = 10_000n;
/** Moves are in hundredths of a basis point (1 cbps = 0,0001 %), as in duel.rs. */
const MOVE_SCALE = 1_000_000n;

/** move_cbps = (end - start) * 1_000_000 / start (BigInt `/` truncates toward zero, like Rust) */
export const moveCbps = (start: bigint, end: bigint) => ((end - start) * MOVE_SCALE) / start;

/**
 * damage = move_cbps * direction * power / 10000, in hundredths of a point
 * (100 = 1 pt = a 1 bps move at ×1,00); power from the (asset, rarity) table.
 */
export const cardDamage = (card: Card, pick: Pick, start: bigint, end: bigint) =>
  (moveCbps(start, end) * BigInt(pick.direction) * BigInt(powerBps(card))) / BPS;

export type CardLine = { card: Card; pick: Pick; start: bigint; end: bigint; move: bigint; damage: bigint };

// Score the opening call against the raw close, before modifiers, flips or rounding.
export function callResult({ start, end, pick }: CardLine) {
  return end === start ? "flat" : (end > start) === (pick.direction > 0) ? "hit" : "miss";
}

export function scoreSide(cards: Card[], deck: Pick[], start: bigint[], end: bigint[]) {
  const lines: CardLine[] = cards.map((card, i) => {
    const s = start[card.asset];
    const e = end[card.asset];
    return { card, pick: deck[i], start: s, end: e, move: moveCbps(s, e), damage: cardDamage(card, deck[i], s, e) };
  });
  return { lines, total: lines.reduce((a, l) => a + l.damage, 0n) };
}

/** Hundredths of a bps as a signed percent: 4 decimals is the full on-chain resolution. */
export const fmtMove = (cbps: bigint, decimals = 4) => {
  const v = Number(cbps) / 10_000;
  const txt = v.toLocaleString(numLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${v > 0 ? "+" : ""}${txt}%`;
};

/** Hundredths of a point as signed points with 2 decimals: 126n -> "+1.26". */
export const fmtPts = (centi: bigint) => {
  if (centi === 0n) return "0";
  const v = Number(centi) / 100;
  return `${v > 0 ? "+" : ""}${v.toLocaleString(numLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * The settle transaction logs `duel end prices request=<id> p0 p1 p2 p3 p4`.
 * Looks for it among the crank's transactions after the end (the crank path)
 * and then the Arena's (manual settle). Returns null if it is not found.
 */
export async function findEndPrices(duel: Duel): Promise<{ prices: bigint[]; sig: string } | null> {
  const endTs = duel.start_ts + duel.duration_s;
  const re = new RegExp(`duel end prices request=${duel.request_id} (-?\\d+) (-?\\d+) (-?\\d+) (-?\\d+) (-?\\d+)`);
  for (const address of [duel.crank, ARENA]) {
    const sigs = await er.getSignaturesForAddress(address, { limit: 100 }, "confirmed");
    // Oldest first from the duel's end: the settle is the first successful run after it.
    const candidates = sigs
      .filter((s) => !s.err && (s.blockTime == null || s.blockTime >= endTs - 2))
      .reverse()
      .slice(0, 12);
    // In parallel: from a far region a dozen sequential reads take several
    // seconds. One unreadable transaction (e.g. a version-1 MagicRoot patch,
    // which web3.js rejects) must not abort the search.
    const txs = await Promise.all(
      candidates.map((s) =>
        er.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null),
      ),
    );
    for (const [i, tx] of txs.entries()) {
      for (const l of tx?.meta?.logMessages ?? []) {
        const m = l.match(re);
        if (m) return { prices: m.slice(1, 6).map((x) => BigInt(x)), sig: candidates[i].signature };
      }
    }
  }
  return null;
}
