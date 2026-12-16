import { useEffect, useRef, useState } from "react";
import { CUSDC, FAUCET_MAX_CLAIMS, fmtUsdc } from "../lib/config";
import { useCountUp } from "../lib/fx";
import { numLocale } from "../lib/i18n";
import { faucetWait, type Funds } from "../lib/game";
import { t } from "../lib/i18n";

type Props = {
  funds: Funds;
  now: number;
  busy: string | null;
  inDuel: boolean;
  owed: bigint;
  onFaucet: () => void;
  onDeposit: () => void;
  onCashOut: () => void;
  onClaimOwed: () => void;
};

let floatSeq = 0;

/**
 * A balance that counts to its new value and floats the change ("+15 cUSDC")
 * above it. The exact value is shown as soon as the count ends.
 */
function Balance({ value }: { value: bigint }) {
  const n = Number(value) / Number(CUSDC);
  const shown = useCountUp(n);
  const prev = useRef(value);
  const [floats, setFloats] = useState<{ id: number; delta: bigint }[]>([]);
  useEffect(() => {
    const delta = value - prev.current;
    prev.current = value;
    if (delta === 0n) return;
    const id = ++floatSeq;
    setFloats((f) => [...f.slice(-2), { id, delta }]);
    // Not cleared on the next change: each float removes itself.
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 1500);
  }, [value]);
  return (
    <strong className="balance">
      {shown === n ? fmtUsdc(value) : shown.toLocaleString(numLocale(), { maximumFractionDigits: 2 })}
      {floats.map((f) => (
        <span key={f.id} className={`balance__float ${f.delta > 0n ? "pos" : "neg"}`} aria-hidden>
          {f.delta > 0n ? "+" : "−"}
          {fmtUsdc(f.delta > 0n ? f.delta : -f.delta)} cUSDC
        </span>
      ))}
    </strong>
  );
}

/**
 * Wallet vs table balances and the actions that move cUSDC between them. The
 * wallet only signs base-layer transactions with no approvals: deposits move
 * tokens out of its own account into its game account; cash out brings them
 * back (the session key moves them on the ER, to the wallet's own account only).
 */
export function Cashier(p: Props) {
  const { funds, now, busy } = p;
  const wallet = funds.wallet ?? 0n;
  const wait = faucetWait(funds.faucet, now);
  const claimsLeft = FAUCET_MAX_CLAIMS - (funds.faucet?.claims ?? 0);
  const faucetLabel =
    wait === null
      ? t("cash.faucetUsed", { n: FAUCET_MAX_CLAIMS })
      : wait > 0
        ? t("cash.faucetWait", { m: Math.floor(wait / 60), s: String(wait % 60).padStart(2, "0") })
        : t("cash.faucet");

  return (
    <section className="panel cashier" data-tour="funds">
      <div className="panel__head">
        <h3>{t("cash.title")}</h3>
      </div>
      <div className="cashier__balances">
        <div>
          <span className="muted small">{t("cash.wallet")}</span>
          <Balance value={wallet} />
        </div>
        <div>
          <span className="muted small">{t("cash.table")}</span>
          {funds.table !== null ? <Balance value={funds.table} /> : <strong>—</strong>}
          {funds.table === null && <span className="muted small">{t("cash.notOpen")}</span>}
        </div>
      </div>

      {funds.inTransit > 0n && (
        <p className="warn small">{t("cash.inTransit", { amount: fmtUsdc(funds.inTransit) })}</p>
      )}
      {p.owed > 0n && (
        <p className="warn small">
          {t("cash.owed", { amount: fmtUsdc(p.owed) })}{" "}
          <button className="btn btn--link" onClick={p.onClaimOwed} disabled={!!busy}>
            {t("cash.claim")}
          </button>
        </p>
      )}

      <div className="cashier__actions">
        <button
          className="btn btn--primary"
          onClick={p.onFaucet}
          disabled={!!busy || wait !== 0}
          title={wait === null ? undefined : t("cash.faucetLeft", { n: claimsLeft, max: FAUCET_MAX_CLAIMS })}
        >
          {busy === "faucet" ? t("cash.busy") : faucetLabel}
        </button>
        {wallet > 0n && (
          <button className="btn btn--ghost" onClick={p.onDeposit} disabled={!!busy}>
            {busy === "deposit" ? t("cash.busy") : t("cash.deposit", { amount: fmtUsdc(wallet) })}
          </button>
        )}
        {(funds.table ?? 0n) + funds.inTransit > 0n && (
          <button className="btn btn--ghost" onClick={p.onCashOut} disabled={!!busy} data-tour="cashout">
            {busy === "cashout"
              ? t("cash.busy")
              : t("cash.cashOut", { amount: fmtUsdc((funds.table ?? 0n) + funds.inTransit) })}
          </button>
        )}
      </div>
      <p className="muted small">{t("cash.what")}</p>
    </section>
  );
}
