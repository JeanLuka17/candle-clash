import { FAUCET_MAX_CLAIMS, fmtUsdc } from "../lib/config";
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
  onClaimOwed: () => void;
};

/**
 * Wallet vs table balances and the actions that put cUSDC on the table. Each
 * is ONE base-layer transaction that only moves tokens out of the wallet's own
 * account into its game account (no approvals). Cash out comes next.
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
          <strong>{funds.table !== null ? fmtUsdc(funds.table) : "—"}</strong>
          {funds.table === null && <span className="muted small">{t("cash.notOpen")}</span>}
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
      </div>
      <p className="muted small">{t("cash.what")}</p>
    </section>
  );
}
