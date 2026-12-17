import { PublicKey, Transaction } from "@solana/web3.js";
import type { TxSigner } from "./chain";
import { t } from "./i18n";

type PhantomProvider = {
  isPhantom?: boolean;
  publicKey: PublicKey | null;
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: PublicKey }>;
  disconnect: () => Promise<void>;
  signTransaction: (tx: Transaction) => Promise<Transaction>;
  signMessage?: (message: Uint8Array, display?: "utf8") => Promise<{ signature: Uint8Array }>;
  signAllTransactions?: (txs: Transaction[]) => Promise<Transaction[]>;
  on: (event: "accountChanged" | "disconnect", cb: (pk?: PublicKey | null) => void) => void;
  removeListener?: (event: "accountChanged" | "disconnect", cb: (pk?: PublicKey | null) => void) => void;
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

export const walletSigner = (p: PhantomProvider, publicKey: PublicKey): TxSigner => {
  // A batch may be simulated while the user switches accounts in Phantom.
  const ensureCurrent = () => {
    if (!p.publicKey?.equals(publicKey)) throw new Error(t("err.walletChanged"));
  };
  async function request<T>(sign: () => Promise<T>) {
    ensureCurrent();
    const signed = await sign();
    ensureCurrent();
    return signed;
  }
  return {
    publicKey,
    sign: tx => request(() => p.signTransaction(tx)),
    signAll: p.signAllTransactions ? txs => request(() => p.signAllTransactions!(txs)) : undefined,
  };
};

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
