import { useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import { FAUCET_URL, MIN_SOL } from "../lib/config";
import { numLocale, t, tr } from "../lib/i18n";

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
      <h3>
        {empty
          ? t("funds.empty")
          : t("funds.low", { sol: solBalance?.toLocaleString(numLocale(), { maximumFractionDigits: 4 }) ?? "?" })}
      </h3>
      <p className="muted">{tr("funds.why", { min: MIN_SOL.toLocaleString(numLocale()) })}</p>
      <ol className="funds__steps">
        <li>{tr("funds.step1")}</li>
        <li>
          {t("funds.step2")}{" "}
          <button className="btn btn--primary" onClick={onAirdrop} disabled={airdropBusy}>
            {airdropBusy ? t("funds.airdropBusy") : t("funds.airdrop")}
          </button>
          {airdropError && <span className="funds__err"> {t("funds.airdropFailed", { reason: airdropError })}</span>}
        </li>
        <li>
          {tr("funds.step3", {
            faucet: (
              <a href={FAUCET_URL} target="_blank" rel="noreferrer">
                faucet.solana.com
              </a>
            ),
            address: (
              <button className="btn btn--link funds__addr" onClick={copy} title={t("funds.copyTitle")}>
                {address.slice(0, 6)}…{address.slice(-6)} · {copied ? t("funds.copied") : t("funds.copy")}
              </button>
            ),
          })}
        </li>
      </ol>
      <p className="muted small">{t("funds.auto")}</p>
    </div>
  );
}
