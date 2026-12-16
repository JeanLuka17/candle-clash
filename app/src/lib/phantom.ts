import { PublicKey, Transaction } from "@solana/web3.js";
import type { TxSigner } from "./chain";

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey: PublicKey | null;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: PublicKey }>;
  disconnect: () => Promise<void>;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signAllTransactions?: (txs: Transaction[]) => Promise<Transaction[]>;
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
