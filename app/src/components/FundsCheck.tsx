import { useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import { FAUCET_URL, MIN_SOL } from "../lib/config";

type Props = {
  wallet: PublicKey;
  solBalance: number | null;
  airdropBusy: boolean;
  airdropError: string | null;
  onAirdrop: () => void;
};

/**
 * Shown while the wallet has too little SOL on devnet. Phantom does not tell a
 * dapp which network it is on, so an empty devnet balance is the signal: the
 * usual cause is a wallet on Mainnet, or a new wallet.
 */
export function FundsCheck({ wallet, solBalance, airdropBusy, airdropError, onAirdrop }: Props) {
  const [copied, setCopied] = useState(false);
  const address = wallet.toBase58();
  const copy = async () => {
    await navigator.clipboard.writeText(address).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const empty = solBalance === 0;

  return (
    <div className="funds" role="status">
      <h3>{empty ? "Tu wallet no tiene SOL en devnet" : `Te falta SOL en devnet (tienes ${solBalance?.toLocaleString("es", { maximumFractionDigits: 4 })})`}</h3>
      <p className="muted">
        Candle Clash corre en <strong>Solana devnet</strong>: el SOL de mainnet no sirve aquí. Para entrar hacen falta
        unos {MIN_SOL.toLocaleString("es")} SOL de devnet (son gratis).
      </p>
      <ol className="funds__steps">
        <li>
          En Phantom: <strong>Ajustes → Configuración de desarrollador → Modo testnet</strong> activado y red{" "}
          <strong>Solana Devnet</strong>. Si Phantom muestra saldo y aquí sale 0, está en Mainnet.
        </li>
        <li>
          Pide SOL de prueba:{" "}
          <button className="btn btn--primary" onClick={onAirdrop} disabled={airdropBusy}>
            {airdropBusy ? "Pidiendo…" : "Pedir 1 SOL de devnet"}
          </button>
          {airdropError && (
            <span className="funds__err">
              {" "}
              El airdrop falló ({airdropError}). Usa el faucet del paso 3.
            </span>
          )}
        </li>
        <li>
          Si el botón falla: abre{" "}
          <a href={FAUCET_URL} target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>
          , elige Devnet y pega tu dirección{" "}
          <button className="btn btn--link funds__addr" onClick={copy} title="Copiar dirección">
            {address.slice(0, 6)}…{address.slice(-6)} · {copied ? "copiada ✓" : "copiar"}
          </button>
        </li>
      </ol>
      <p className="muted small">El saldo se actualiza solo cada pocos segundos.</p>
    </div>
  );
}
