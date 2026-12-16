// Leaderboard read straight from the chain, no program change and no indexer.
//
// Every Player is delegated to the ER, so on base its account belongs to the
// Delegation Program (with the Player bytes as of delegation) and the live
// copy is on the ER. The list of players is the union of three reads, so a
// player the ER has not loaded yet still shows up:
//   - ER getProgramAccounts(program): the live, delegated Players it knows;
//   - base getProgramAccounts(Delegation Program), Player discriminator, then
//     kept only if the address is this program's Player PDA of its authority
//     (the chips program 5jyX… has the same discriminator and layout);
//   - base getProgramAccounts(program): Players created but never delegated.
// Then the live data of every address is read from the ER in one batch;
// base bytes are the fallback.
//
// cUSDC won is not shown: the Player stores no amounts, the ER returns no
// token balances in transactions, and the game account appears in every
// crank run (~77 per duel), so summing it from history is not practical.
import { PublicKey, type AccountInfo, type GetProgramAccountsFilter } from "@solana/web3.js";
import { utils } from "@coral-xyz/anchor";
import { base, coder, er, idl } from "./chain";
import { DELEGATION_PROGRAM, PROGRAM_ID } from "./config";
import { playerAddress } from "./game";

export type LeaderRow = {
  wallet: PublicKey;
  wins: number;
  losses: number;
  /** Ties: duels played that were neither a win nor a loss (voids are not counted on-chain). */
  draws: number;
  played: number;
  /** wins / played, 0..1; null with no duels. */
  winRate: number | null;
};

const PLAYER_DISC: number[] = (idl.accounts ?? []).find((a) => a.name === "Player")!.discriminator;
const PLAYER_SIZE = 144;

const filters: GetProgramAccountsFilter[] = [
  { dataSize: PLAYER_SIZE },
  { memcmp: { offset: 0, bytes: utils.bytes.bs58.encode(Buffer.from(PLAYER_DISC)) } },
];

type Raw = { pubkey: PublicKey; account: AccountInfo<Buffer> };

/** Authority stored in a Player's bytes, if `address` is its PDA under this program. */
function authorityOf(address: PublicKey, data: Buffer): PublicKey | null {
  if (data.length < 40) return null;
  const authority = new PublicKey(data.subarray(8, 40));
  return playerAddress(authority).equals(address) ? authority : null;
}

export function toRow(data: Buffer): LeaderRow {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d: any = coder.accounts.decode("Player", data);
  const played = Number(d.duels_played);
  const wins = Number(d.wins);
  const losses = Number(d.losses);
  return {
    wallet: d.authority,
    wins,
    losses,
    draws: Math.max(0, played - wins - losses),
    played,
    winRate: played > 0 ? wins / played : null,
  };
}

/** Most wins first, then best win rate, then fewest losses, then address (stable). */
export function rankRows(rows: LeaderRow[]): LeaderRow[] {
  return [...rows].sort(
    (a, b) =>
      b.wins - a.wins ||
      (b.winRate ?? -1) - (a.winRate ?? -1) ||
      a.losses - b.losses ||
      a.wallet.toBase58().localeCompare(b.wallet.toBase58()),
  );
}

export async function fetchLeaderboard(): Promise<LeaderRow[]> {
  const sources = await Promise.allSettled([
    er.getProgramAccounts(PROGRAM_ID, { filters }),
    base.getProgramAccounts(DELEGATION_PROGRAM, { filters }),
    base.getProgramAccounts(PROGRAM_ID, { filters }),
  ]);
  if (sources.every((s) => s.status === "rejected")) {
    throw (sources[0] as PromiseRejectedResult).reason;
  }

  // address -> best known bytes (ER first, then base)
  const known = new Map<string, Buffer>();
  for (const s of sources) {
    if (s.status !== "fulfilled") continue;
    for (const { pubkey, account } of s.value as Raw[]) {
      if (!authorityOf(pubkey, account.data)) continue;
      if (!known.has(pubkey.toBase58())) known.set(pubkey.toBase58(), account.data);
    }
  }

  // Live data from the ER (it loads delegated accounts on request).
  const addresses = [...known.keys()].map((k) => new PublicKey(k));
  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    try {
      const infos = await er.getMultipleAccountsInfo(chunk, "confirmed");
      infos.forEach((info, j) => {
        if (info && info.owner.equals(PROGRAM_ID) && info.data.length === PLAYER_SIZE) {
          known.set(chunk[j].toBase58(), info.data);
        }
      });
    } catch (e) {
      console.warn("leaderboard: ER batch read failed, using base data", e);
    }
  }

  return rankRows([...known.values()].map(toRow));
}
