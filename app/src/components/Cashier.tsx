import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, CircleAlert, Coins, Gift, Wallet } from "lucide-react";
import { CUSDC, FAUCET_MAX_CLAIMS, fmtUsdc } from "../lib/config";
import { sfx, useCountUp } from "../lib/fx";
import { numLocale, t } from "../lib/i18n";
import { faucetWait, type Funds } from "../lib/game";
import "../styles/lobby.css";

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
    <strong className="cc-balance">
      {shown === n ? fmtUsdc(value) : shown.toLocaleString(numLocale(), { maximumFractionDigits: 2 })}
      {floats.map((f) => (
        <span key={f.id} className="cc-delta" data-positive={f.delta > 0n} aria-hidden>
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
  const [open, setOpen] = useState(false);
  const es = numLocale() === "es";
  const { funds, now, busy } = p;
  const wallet = funds.wallet ?? 0n;
  const withdraw = (funds.table ?? 0n) + funds.inTransit;
  const alert = funds.inTransit > 0n || p.owed > 0n;
  const wait = faucetWait(funds.faucet, now);
  const claimsLeft = FAUCET_MAX_CLAIMS - (funds.faucet?.claims ?? 0);
  const faucetLabel =
    wait === null
      ? t("cash.faucetUsed", { n: FAUCET_MAX_CLAIMS })
      : wait > 0
        ? t("cash.faucetWait", { m: Math.floor(wait / 60), s: String(wait % 60).padStart(2, "0") })
        : t("cash.faucet");

  return (
    <section className="cc-lobby cc-hud" data-tour="funds" aria-label={t("cash.title")}>
      <button className="cc-hud__toggle" aria-expanded={open} aria-controls="cash-actions"
        onClick={() => { sfx.tap(); setOpen(!open); }}>
        <span className="cc-hud__sum" title={t("cash.table")}>
          <Coins size={20} aria-hidden />
          <span>{t("stat.table")}</span>
          {funds.table !== null ? <Balance value={funds.table} /> : <strong>—</strong>}
          <small>cUSDC</small>
        </span>
        <span className="cc-hud__sum" title={t("cash.wallet")}>
          <Wallet size={17} aria-hidden />
          <span>{t("stat.wallet")}</span>
          <Balance value={wallet} />
          <small>cUSDC</small>
        </span>
        {alert && (
          <span className="cc-hud__alert" role="status">
            <CircleAlert size={16} aria-hidden />
            {p.owed > 0n ? t("cash.claim") : (es ? "En tránsito" : "In transit")} {fmtUsdc(p.owed || funds.inTransit)}
          </span>
        )}
        <span className="cc-hud__label">
          {es ? "Fondos" : "Funds"} <ChevronDown size={16} aria-hidden />
        </span>
      </button>
      <div className="cc-hud__drawer" id="cash-actions">
        {funds.table === null && <p className="cc-note">{t("cash.notOpen")}</p>}
        {funds.inTransit > 0n && (
          <p className="cc-lobby-warn">{t("cash.inTransit", { amount: fmtUsdc(funds.inTransit) })}</p>
        )}
        {p.owed > 0n && (
          <div className="cc-hud__owed">
            {t("cash.owed", { amount: fmtUsdc(p.owed) })}
            <button className="cc-action" onClick={() => { sfx.tap(); p.onClaimOwed(); }} disabled={!!busy}>
              {busy === "owed" ? t("cash.busy") : t("cash.claim")}
            </button>
          </div>
        )}
        <div className="cc-hud__actions">
          <button
            className="cc-action"
            onClick={() => { sfx.tap(); p.onFaucet(); }}
            disabled={!!busy || wait !== 0}
            title={wait === null ? undefined : t("cash.faucetLeft", { n: claimsLeft, max: FAUCET_MAX_CLAIMS })}
          >
            <Gift size={18} aria-hidden />
            {busy === "faucet" ? t("cash.busy") : faucetLabel}
          </button>
          <button className="cc-secondary" onClick={() => { sfx.tap(); p.onDeposit(); }} disabled={!!busy || wallet <= 0n}>
            <ArrowDownLeft size={18} aria-hidden />
            {busy === "deposit" ? t("cash.busy") : t("cash.deposit", { amount: fmtUsdc(wallet) })}
          </button>
          <button className="cc-secondary" onClick={() => { sfx.tap(); p.onCashOut(); }}
            disabled={!!busy || withdraw <= 0n} data-tour="cashout">
            <ArrowUpRight size={18} aria-hidden />
            {busy === "cashout" ? t("cash.busy") : t("cash.cashOut", { amount: fmtUsdc(withdraw) })}
          </button>
        </div>
        <p className="cc-note">{t("cash.what")}</p>
      </div>
    </section>
  );
}
