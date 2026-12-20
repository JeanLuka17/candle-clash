import { PublicKey } from "@solana/web3.js";
import idl from "../idl/candle_clash.json";
import { numLocale } from "./i18n";

const env = import.meta.env;

export const BASE_RPC: string = env.VITE_BASE_RPC ?? "https://rpc.magicblock.app/devnet";
export const ER_RPC: string = env.VITE_ER_RPC ?? "https://devnet-as.magicblock.app/";
/** ER validator the Player is pinned to on delegation (devnet-as). */
export const ER_VALIDATOR = new PublicKey(
  env.VITE_ER_VALIDATOR ?? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);

export const PROGRAM_ID = new PublicKey(idl.address);
export function parseBossEventId(value?: string): bigint | null {
  if (!value || !/^[1-9]\d{0,19}$/.test(value)) return null;
  const id = BigInt(value);
  return id <= 0xffff_ffff_ffff_ffffn ? id : null;
}
export const WORLD_BOSS_EVENT = parseBossEventId(env.VITE_WORLD_BOSS_EVENT);
// A Phantom connection remounts the account-specific React tree. Only resume
// the public event configured by the operator; a link cannot select another PDA.
export const BOSS_ROUTE = WORLD_BOSS_EVENT ? `#world-boss=${WORLD_BOSS_EVENT}` : null;
export const DELEGATION_PROGRAM = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
export const SESSION_PROGRAM = new PublicKey("KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5");

/** Oracle feeds in asset order (SOL, BTC, ETH, BONK, PEPE), as in oracle.rs. */
export const FEEDS = [
  "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu",
  "71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr",
  "5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG",
  "4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss",
  "4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x",
].map((k) => new PublicKey(k));

export const ASSETS = ["SOL", "BTC", "ETH", "BONK", "PEPE"] as const;
export const ASSET_NAMES = ["Solana", "Bitcoin", "Ethereum", "Bonk", "Pepe"] as const;

/**
 * Damage multiplier in bps by [asset][rarity]; mirrors POWER_BPS_TABLE in
 * programs/candle-clash/src/state.rs (derivation: analysis/REPORT.md). The
 * program scores with this table, not with the power stored on the card.
 */
export const POWER_BPS_TABLE: readonly (readonly number[])[] = [
  [14_400, 18_000, 21_600, 28_800], // SOL
  [14_200, 17_700, 21_300, 28_300], // BTC
  [14_000, 17_500, 21_000, 28_000], // ETH
  [10_400, 13_000, 15_600, 20_900], // BONK
  [10_000, 12_500, 15_000, 20_000], // PEPE
];

export const powerBps = (card: { asset: number; rarity: number }) =>
  POWER_BPS_TABLE[card.asset]?.[card.rarity] ?? 0;

/** "×1.44" (EN) / "×1,44" (ES) */
export const fmtPower = (card: { asset: number; rarity: number }) =>
  "×" + (powerBps(card) / 10_000).toLocaleString(numLocale(), { minimumFractionDigits: 2 });

// ---------------------------------------------------------------- cUSDC
/** Devnet test token (6 decimals). Mint authority: the dev wallet; no freeze authority. */
export const CUSDC_MINT = new PublicKey("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
export const CUSDC_DECIMALS = 6;
export const CUSDC = 1_000_000n;

// Mirrors state.rs (amounts in base units, 1 cUSDC = 1_000_000).
export const PACK_PRICE = 10n * CUSDC;
/** cUSDC paid by sell_card, by rarity (state.rs SELL_PRICE_BY_RARITY). */
export const SELL_PRICE_BY_RARITY = [1n * CUSDC, 3n * CUSDC, 8n * CUSDC, 25n * CUSDC] as const;
export const MIN_STAKE = CUSDC / 10n;
/** Duel voided because an oracle price was abnormal (state.rs WINNER_VOID_PRICE). */
export const WINNER_VOID_PRICE = 4;
/** Voided, stake refunded: 3 settled too late, 4 abnormal price. */
export const isVoid = (winner: number) => winner === 3 || winner === WINNER_VOID_PRICE;
export const MAX_STAKE = 100n * CUSDC;
export const FAUCET_AMOUNT = 100n * CUSDC;
export const FAUCET_MAX_CLAIMS = 3;
export const FAUCET_COOLDOWN_S = 600;
/** A duel unsettled this long after its end (or stuck in VRF this long) can be expired: the stake becomes claimable. */
export const STALE_DUEL_S = 300;

/** "12.5" / "12,5": base units to cUSDC, trailing zeros trimmed (up to 6 decimals). */
export const fmtUsdc = (v: bigint) =>
  (Number(v) / Number(CUSDC)).toLocaleString(numLocale(), { maximumFractionDigits: CUSDC_DECIMALS });

/** "12.5" or "12,5" to base units; null if not a valid amount. */
export function parseUsdc(text: string): bigint | null {
  const m = text.trim().replace(",", ".").match(/^(\d{0,9})(?:\.(\d{0,6}))?$/);
  if (!m || (m[1] === "" && !m[2])) return null;
  return BigInt(m[1] || "0") * CUSDC + BigInt((m[2] ?? "").padEnd(6, "0") || "0");
}

export const PACK_SIZE = 3;
export const MAX_CARDS = 16;
export const DECK_SIZE = 3;
export const NO_DUEL = 255;
export const DUEL_DURATION_S = 60;
export const SETTLE_GRACE_S = 10;
export const VRF_TIMEOUT_S = 30;
export const DIRECTION_LONG = 1;
export const DIRECTION_SHORT = -1;
export const DUEL_RUNNING = 2;
export const DUEL_RESOLVED = 3;
export const DUEL_PENDING_VRF = 4;

/** Session lifetime (the session program caps it at 7 days). */
export const SESSION_VALIDITY_S = 24 * 60 * 60;
/** One-time top-up so the session key can pay for its ER transactions. */
export const SESSION_TOPUP_LAMPORTS = 5_000_000;
/** Devnet base drops transactions without a priority fee under load; the ER needs none. */
export const PRIORITY_MICROLAMPORTS = 20_000;

/**
 * Devnet SOL needed to enter: onboarding measured at 0,0096 SOL (rent for the
 * Player, delegation records and session token, plus the 0,005 session top-up
 * and fees), plus ~0,009 SOL for cUSDC (token account, faucet record, eSPL
 * deposit: measured 0,0069 SOL in spikes/cusdc). The margin covers rebroadcasts
 * with a priority fee.
 */
export const MIN_SOL = 0.03;
/** One-click airdrop through the base RPC (MagicBlock's devnet RPC serves airdrops; api.devnet's is closed). */
export const AIRDROP_SOL = 1;
export const FAUCET_URL = "https://faucet.solana.com";
