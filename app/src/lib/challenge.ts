import { ed25519 } from "@noble/curves/ed25519";
import { PublicKey } from "@solana/web3.js";
import { ASSETS } from "./config";
import { card, type Hand } from "./arcade";
import type { getPhantom } from "./phantom";
import type { Profile } from "./progress";

// Friendly asynchronous games: two signed messages, no transaction or server.
// The outcome is reproducible from both signatures and never enters the ER.
type Offer = {
  from: string; to: string; nonce: string; picks: string; signature: string;
};
export type Challenge = Offer & { reply?: string; proof?: string };
const prefix = "#clash=";
export const inviteInUrl = () => location.hash.startsWith(prefix);
const encode = (s: string) => new TextEncoder().encode(s);
const message = (c: Challenge, reply: boolean) => encode([
  "Candle Clash / friendly PvP v1 / no funds",
  `From: ${c.from}`, `To: ${c.to}`, `Match: ${c.nonce}`,
  ...(reply ? [`Accept: ${c.signature}`] : []),
  (reply ? c.reply! : c.picks).split("").map(s =>
    `${ASSETS[Number(s) % 5]} ${Number(s) < 5 ? "LONG" : "SHORT"}`).join(" | "),
].join("\n"));

function address(key: string) {
  if (typeof key !== "string" || key.length > 44) throw Error();
  const pk = new PublicKey(key);
  if (pk.toBase58() !== key || !PublicKey.isOnCurve(pk.toBytes())) throw Error();
  return pk;
}

export function readChallenge(hash: string): Challenge | null {
  if (!hash.startsWith(prefix) || hash.length > 800) return null;
  try {
    const tuple = JSON.parse(atob(hash.slice(prefix.length)));
    if (!Array.isArray(tuple) || ![5,7].includes(tuple.length) || !tuple.every(x => typeof x === "string")) return null;
    const [from, to, nonce, picks, signature, reply, proof] = tuple;
    const c = { from, to, nonce, picks, signature, reply, proof };
    if (from === to || !/^[a-f0-9]{32}$/.test(nonce)) return null;
    const valid = (s: string) => /^\d{3}$/.test(s) && new Set([...s].map(d => Number(d) % 5)).size === 3;
    const verify = (key: PublicKey, sig: string, answer: boolean) => {
      const bytes = Buffer.from(sig,"base64");
      return bytes.length === 64 && bytes.toString("base64") === sig &&
        ed25519.verify(bytes, message(c, answer), key.toBytes(), {zip215:false});
    };
    const host = address(from), guest = address(to);
    if (!valid(picks) || !verify(host,signature,false)) return null;
    if (tuple.length === 7 && (!valid(reply) || !verify(guest,proof,true))) return null;
    return c;
  } catch { return null; }
}

export const inviteLink = (c: Challenge) => {
  const tuple = [c.from,c.to,c.nonce,c.picks,c.signature];
  if (c.reply && c.proof) tuple.push(c.reply,c.proof);
  return location.origin + location.pathname + prefix + btoa(JSON.stringify(tuple));
};

export const challengeId = (c: Challenge) => `pvp:${c.from}:${c.nonce}`;

/** Pin the first verified answer on this device. Reopening an offer replays
 * it instead of allowing a second hand to overwrite the same result. */
export function rememberReply(profile: Profile, c: Challenge) {
  const id = challengeId(c);
  if (!c.proof || profile.replies[id]) return profile;
  return {...profile, replies: {...profile.replies, [id]: new URL(inviteLink(c)).hash}};
}

export function unpack(picks: string): Hand {
  return {
    cards: [...picks].map(s => card(Number(s) % 5)),
    deck: [...picks].map((s, card_idx) => ({card_idx, direction:Number(s) < 5 ? 1 : -1})),
  };
}

export async function signChallenge(phantom: ReturnType<typeof getPhantom>, wallet: PublicKey, target: string,
  hand: Hand, offer: Challenge | null) {
  const from = wallet.toBase58();
  if (!phantom?.signMessage || !phantom.publicKey?.equals(wallet)) throw Error();
  const picks = hand.cards.map((c,i) => c.asset + (hand.deck[i].direction < 0 ? 5 : 0)).join("");
  if (offer && (offer.to !== from || offer.reply)) throw Error();
  const c: Challenge = offer ? {...offer,reply:picks} : {
    from, to: address(target.trim()).toBase58(), picks,
    nonce: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex"), signature:"",
  };
  if (c.from === c.to) throw Error();
  const {signature} = await phantom.signMessage(message(c, !!offer), "utf8");
  if (!phantom.publicKey?.equals(wallet)) throw Error();
  const sig = Buffer.from(signature).toString("base64");
  if (offer) c.proof = sig;
  else c.signature = sig;
  const url = new URL(inviteLink(c));
  if (!readChallenge(url.hash)) throw Error();
  return c;
}

export async function challengeSeed(c: Challenge) {
  if (!c.proof) throw Error();
  const digest = await crypto.subtle.digest("SHA-256", encode(`${c.signature}:${c.proof}`));
  return new DataView(digest).getUint32(0);
}
