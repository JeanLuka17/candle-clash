import { FAUCET_MAX_CLAIMS, SESSION_ALLOWANCE, fmtUsdc } from "../lib/config";
import { faucetWait, type Funds } from "../lib/game";
import { t } from "../lib/i18n";

type Props = {
  funds: Funds;
  allowance: bigint;
  now: number;
  busy: string | null;
  inDuel: boolean;
  owed: bigint;
  onFaucet: () => void;
  onDeposit: () => void;
  onCashOut: () => void;
  onReapprove: () => void;
  onClaimOwed: () => void;
};

/** Wallet vs table balances and the actions that move cUSDC between them. */
export function Cashier(p: Props) {
  const { funds, allowance, now, busy } = p;
  const wallet = funds.wallet ?? 0n;
  const table = funds.table?.amount ?? 0n;
  const wait = faucetWait(funds.faucet, now);
  const claimsLeft = FAUCET_MAX_CLAIMS - (funds.faucet?.claims ?? 0);
  // Re-authorizing only makes sense with something on the table to spend.
  const lowAllowance =
    !!funds.table && table > 0n && allowance < (table < SESSION_ALLOWANCE ? table : SESSION_ALLOWANCE) / 2n;
  const faucetLabel =
    wait === null
      ? t("cash.faucetUsed", { n: FAUCET_MAX_CLAIMS })
      : wait > 0
        ? t("cash.faucetWait", { m: Math.floor(wait / 60), s: String(wait % 60).padStart(2, "0") })
        : t("cash.faucet");

  return (
    <section className="panel cashier">
      <div className="panel__head">
        <h3>{t("cash.title")}</h3>
      </div>
      <div className="cashier__balances">
        <div>
          <span className="muted small">{t("cash.wallet")}</span>
          <strong>{fmtUsdc(wallet)}</strong>
        </div>
        <div>
          <span className="muted small">{t("cash.table")}</span>
          <strong>{funds.table ? fmtUsdc(table) : "—"}</strong>
          {!funds.table && <span className="muted small">{t("cash.notOpen")}</span>}
        </div>
        <div>
          <span className="muted small">{t("cash.allowance")}</span>
          <strong>{fmtUsdc(allowance)}</strong>
        </div>
      </div>

      {p.owed > 0n && (
        <p className="warn small">
          {t("cash.owed", { amount: fmtUsdc(p.owed) })}{" "}
          <button className="btn btn--link" onClick={p.onClaimOwed} disabled={!!busy}>
            {t("cash.claim")}
          </button>
        </p>
      )}
      {lowAllowance && <p className="warn small">{t("cash.lowAllowance", { amount: fmtUsdc(allowance) })}</p>}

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
        {lowAllowance && (
          <button className="btn btn--ghost" onClick={p.onReapprove} disabled={!!busy}>
            {busy === "approve" ? t("cash.busy") : t("cash.reapprove")}
          </button>
        )}
        {table > 0n && (
          <button
            className="btn btn--ghost"
            onClick={p.onCashOut}
            disabled={!!busy || p.inDuel}
            title={p.inDuel ? t("cash.duelLock") : undefined}
          >
            {busy === "cashout" ? t("cash.busy") : t("cash.cashOut", { amount: fmtUsdc(table) })}
          </button>
        )}
      </div>
      <p className="muted small">{t("cash.what")}</p>
    </section>
  );
}
