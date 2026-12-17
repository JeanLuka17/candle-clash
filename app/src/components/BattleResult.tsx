import { Coins, RotateCcw, ShieldCheck, Swords, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { explorerTx } from "../lib/chain";
import { ASSETS, DIRECTION_LONG, fmtPower, fmtUsdc, isVoid, WINNER_VOID_PRICE } from "../lib/config";
import type { Duel, Pick } from "../lib/game";
import { numLocale, t, tr, winnerText } from "../lib/i18n";
import { fmtMove, fmtPrice, fmtPts, type CardLine } from "../lib/prices";
import "../styles/battle-finale.css";

function explain({ winner, score_a: a, score_b: b, stake }: Duel, neutral: boolean) {
  const es = numLocale() === "es";
  if (neutral && isVoid(winner)) return es ? "El duelo no cuenta para el ranking." : "This duel does not count towards the ranking.";
  if (neutral && a === b) return es ? "Mismo puntaje." : "Equal scores.";
  if (winner === WINNER_VOID_PRICE) return es
    ? "Un precio salió de su rango o se movió más de 5 %. El duelo no cuenta en tu récord."
    : "A price left its normal range or moved more than 5%. The duel does not count in your record.";
  if (winner === 3) return es
    ? "Tu apuesta es reembolsable. Si queda saldo pendiente, reclámalo en caja."
    : "Your stake is refundable. Claim any outstanding balance at the cashier.";
  if (!stake && a === b) return es ? "Mismo puntaje." : "Equal scores.";
  if (a === 0n && b === 0n) return t("live.why.noMove");
  if (!neutral && a < 0n && b < 0n) {
    if (winner === 1) return es ? "Ambos perdieron puntos, pero tú perdiste menos." : "Both lost points, but you lost fewer.";
    if (winner === 2) return es ? "Ambos perdieron puntos, pero NEXUS perdió menos." : "Both lost points, but NEXUS lost fewer.";
  }
  if (a === b) return es ? "Mismo puntaje. Recuperas tu apuesta." : "Equal scores. Your stake is returned.";
  const gap = fmtPts(a > b ? a - b : b - a);
  return `${es ? "Ventaja final" : "Winning margin"} · ${gap} pts`;
}

export function BattleResult({ duel, player, rival, watch, demo }: { duel: Duel; player: string; rival: string; watch?: boolean; demo: boolean }) {
  const es = numLocale() === "es";
  const win = duel.winner === 1;
  const loss = duel.winner === 2;
  const victor = loss ? rival : player;
  const label = loss || (watch && win) ? (es ? `Ganó ${victor}` : `${victor} won`) : winnerText(duel.winner);
  const staked = duel.stake > 0n;
  const voided = isVoid(duel.winner);
  const prize = win ? duel.stake * 2n : loss ? 0n : duel.stake;
  const net = prize - duel.stake;
  const gap = duel.score_a - duel.score_b;
  const amount = (value: bigint) => `${fmtUsdc(value)} ${t("live.chips")}`;
  const metric = staked ? amount(prize) : `${fmtPts(gap < 0n ? -gap : gap)} pts`;
  const caption = !staked ? (es ? "Margen final" : "Final margin")
    : voided ? (es ? "Apuesta reembolsable" : "Refundable stake")
    : loss ? (es ? "Premio" : "Payout")
    : win ? (es ? "Premio total" : "Total payout")
    : (es ? "Apuesta devuelta" : "Stake returned");
  const Icon = win ? Trophy : voided ? ShieldCheck : staked ? Coins : Swords;
  return (
    <div className={`battle-result battle-finale ${win ? "is-win" : loss ? "is-loss" : duel.winner === WINNER_VOID_PRICE ? "is-anomaly" : ""}`} role="status">
      <div className="finale-emblem" aria-hidden="true"><Icon size={26} /></div>
      <div className="finale-heading">
        <small>{demo ? "Demo" : staked ? (es ? "Fichas de prueba · Devnet" : "Test tokens · Devnet")
          : (es ? "Sin apuesta" : "No stakes")}</small>
        <h2>{label}</h2>
      </div>
      {(!voided || staked) && <div className="finale-metric">
        <small>{caption}</small>
        <strong>{metric}</strong>
        {staked && (win || loss) && <small>
          {es ? "Balance neto" : "Net result"} · {net < 0n ? "−" : "+"}{amount(net < 0n ? -net : net)}
        </small>}
      </div>}
      <span>{explain(duel, !!watch || rival !== "NEXUS")}</span>
    </div>
  );
}

type Side = { lines: CardLine[]; total: bigint };

function SideBreakdown({ side, rival, name, initial }: { side: Side; rival?: boolean; name: string; initial?: Pick[] }) {
  return (
    <table className={`battle-table ${rival ? "battle-rival" : ""}`}>
      <caption>{name}</caption>
      <thead>
        <tr>
          <th>{t("live.th.card")}</th>
          <th>{t("live.th.start")} / {t("live.th.end")}</th>
          <th>{t("live.th.move")}</th>
          <th>{t("live.th.damage")}</th>
        </tr>
      </thead>
      <tbody>
        {side.lines.map(({ card, pick, start, end, move, damage }, i) => (
          <tr key={i}>
            <th scope="row">
              {ASSETS[card.asset]} {fmtPower(card)}
              <small className={pick.direction === DIRECTION_LONG ? "pos" : "neg"}>
                {initial && initial[i].direction !== pick.direction && (initial[i].direction === DIRECTION_LONG ? "↑ → " : "↓ → ")}
                {pick.direction === DIRECTION_LONG ? "▲ LONG" : "▼ SHORT"}
              </small>
            </th>
            <td><span>{fmtPrice(start, card.asset)}</span>{fmtPrice(end, card.asset)}</td>
            <td className={move > 0n ? "pos" : move < 0n ? "neg" : ""}>{fmtMove(move)}</td>
            <td className={damage > 0n ? "pos" : damage < 0n ? "neg" : ""}>{fmtPts(damage)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><th colSpan={3}>{t("live.total")}</th><td>{fmtPts(side.total)}</td></tr>
      </tfoot>
    </table>
  );
}

type Props = {
  duel: Duel;
  me: Side | null;
  bot: Side | null;
  replay: boolean;
  matches: boolean;
  missing: boolean;
  sig: string | null;
  busy: boolean;
  onDone: () => void;
  player: string;
  rival: string;
  children?: ReactNode;
  initial?: Pick[];
  action?: string;
};

export function BattleSummary({ duel, me, bot, replay, matches, missing, sig, busy, onDone, player, rival, children, action, initial }: Props) {
  const es = numLocale() === "es";
  const estimated = !sig && !replay;
  return (
    <div className="battle-summary">
      {children}
      {!isVoid(duel.winner) && (
        <>
          {me && bot && (
            <>
              <h3>
                {es ? "Daño por carta" : "Damage by card"}
                {estimated && <small>{es ? "Estimación" : "Estimate"}</small>}
              </h3>
              <div className="battle-tables">
                <SideBreakdown side={me} name={player} initial={initial}/>
                <SideBreakdown side={bot} name={rival} rival />
              </div>
            </>
          )}
          {!replay && (
            <p role="status">
              {sig ? (
                <>
                  {matches ? t("live.match") : t("live.mismatch")}
                  {tr("live.finalFrom", {
                    tx: <a href={explorerTx(sig, "er")} target="_blank" rel="noreferrer">{t("live.settleTx")}</a>,
                  })}
                </>
              ) : missing ? t("live.missing") : t("live.searching")}
            </p>
          )}
        </>
      )}
      <button type="button" className="btn btn--primary" disabled={busy} onClick={onDone}>
        {replay ? <RotateCcw size={17} aria-hidden /> : <Swords size={17} aria-hidden />}
        {action ?? (replay ? (es ? "Volver a ver" : "Replay") : t("live.newDuel"))}
      </button>
    </div>
  );
}
