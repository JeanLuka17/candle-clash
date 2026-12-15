import { PublicKey } from "@solana/web3.js";
import idl from "../idl/candle_clash.json";

const env = import.meta.env;

export const BASE_RPC: string = env.VITE_BASE_RPC ?? "https://rpc.magicblock.app/devnet";
export const ER_RPC: string = env.VITE_ER_RPC ?? "https://devnet-as.magicblock.app/";
/** ER validator the Player is pinned to on delegation (devnet-as). */
export const ER_VALIDATOR = new PublicKey(
  env.VITE_ER_VALIDATOR ?? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);

export const PROGRAM_ID = new PublicKey(idl.address);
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
export const RARITIES = ["Común", "Rara", "Épica", "Legendaria"] as const;

// Mirrors state.rs.
export const PACK_PRICE = 100;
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
export const WINNER = ["Empate", "Ganaste", "Ganó el bot", "Anulado (reembolso)"] as const;

/** Session lifetime (the session program caps it at 7 days). */
export const SESSION_VALIDITY_S = 24 * 60 * 60;
/** One-time top-up so the session key can pay for its ER transactions. */
export const SESSION_TOPUP_LAMPORTS = 5_000_000;
/** Devnet base drops transactions without a priority fee under load; the ER needs none. */
export const PRIORITY_MICROLAMPORTS = 20_000;
