import { PublicKey, Transaction } from "@solana/web3.js";
import type { TxSigner } from "./chain";

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey: PublicKey | null;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: PublicKey }>;
  disconnect: () => Promise<void>;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions?: (txs: Transaction[]) => Promise<Transaction[]>;
  /** Only used by the hidden diagnostic page (/?diag=1). */
  signMessage?: (message: Uint8Array, display?: "utf8" | "hex") => Promise<{ signature: Uint8Array; publicKey: PublicKey }>;
  on: (event: "accountChanged" | "disconnect", cb: (pk?: PublicKey | null) => void) => void;
  removeAllListeners?: (event: string) => void;
};

declare global {
  interface Window {
    phantom?: { solana?: PhantomProvider };
  }
}

export const getPhantom = (): PhantomProvider | null => {
  const p = window.phantom?.solana;
  return p?.isPhantom ? p : null;
};

export const walletSigner = (p: PhantomProvider, publicKey: PublicKey): TxSigner => ({
  publicKey,
  sign: (tx) => p.signTransaction(tx),
  signAll: p.signAllTransactions ? (txs) => p.signAllTransactions!(txs) : undefined,
});

/** Phone or tablet browser (iPadOS reports itself as a Mac with touch). */
export const isMobileBrowser = () =>
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Phantom universal link that opens `url` inside the Phantom app's browser,
 * where the wallet is injected (phones have no extensions). If the app is not
 * installed, the link leads to Phantom's download page.
 */
export const phantomBrowseLink = (url: string) =>
  `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;
