import type { PublicKey } from "@solana/web3.js";
import type { BaseState } from "../lib/game";
import { MIN_SOL } from "../lib/config";
import { numLocale, t } from "../lib/i18n";
import { FundsCheck } from "./FundsCheck";

type Props = {
  wallet: PublicKey;
  baseState: BaseState;
  hasPlayerOnEr: boolean;
  solBalance: number | null;
  busy: boolean;
  airdropBusy: boolean;
  airdropError: string | null;
  onEnter: () => void;
  onAirdrop: () => void;
};

export function Onboarding(p: Props) {
  const { baseState, hasPlayerOnEr, solBalance, busy, onEnter } = p;
  const steps = [
    { done: baseState !== "missing", text: t("onb.step1") },
    {
      done: baseState === "delegated",
      text: t("onb.step2"),
    },
    { done: false, text: t("onb.step3") },
  ];
  // A returning player renewing the session needs far less than a new one, but
  // the session top-up alone is 0.005 SOL: keep one threshold.
  const lowSol = solBalance !== null && solBalance < MIN_SOL;
  return (
    <section className="panel onboarding">
      <h2>{baseState === "delegated" ? t("onb.titleRenew") : t("onb.titleNew")}</h2>
      <p className="muted">
        {baseState === "delegated"
          ? t("onb.subRenew")
          : t("onb.subNew")}
      </p>
      {lowSol && (
        <FundsCheck
          wallet={p.wallet}
          solBalance={solBalance}
          airdropBusy={p.airdropBusy}
          airdropError={p.airdropError}
          onAirdrop={p.onAirdrop}
        />
      )}
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? "is-done" : ""}>
            <span className="steps__dot">{s.done ? "✓" : i + 1}</span>
            {s.text}
          </li>
        ))}
      </ol>
      {baseState === "delegated" && !hasPlayerOnEr && (
        <p className="muted">{t("onb.waitingEr")}</p>
      )}
      <button className="btn btn--primary btn--lg" onClick={onEnter} disabled={busy || lowSol || solBalance === null}>
        {busy ? t("onb.busy") : baseState === "delegated" ? t("onb.signSession") : t("onb.signEnter")}
      </button>
      {!lowSol && solBalance !== null && (
        <p className="muted small">
          {t("onb.balance", {
            sol: solBalance.toLocaleString(numLocale(), { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
          })}
        </p>
      )}
    </section>
  );
}
