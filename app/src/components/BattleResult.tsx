import { RotateCcw, Swords } from "lucide-react";
import { explorerTx } from "../lib/chain";
import { ASSETS, DIRECTION_LONG, fmtPower, fmtUsdc, isVoid, WINNER_VOID_PRICE } from "../lib/config";
import type { Duel } from "../lib/game";
import { numLocale, t, tr, winnerText } from "../lib/i18n";
import { fmtMove, fmtPrice, fmtPts, type CardLine } from "../lib/prices";

function explain({ winner, score_a: a, score_b: b }: Duel) {
  const es = numLocale() === "es";
  if (winner === WINNER_VOID_PRICE) return es
    ? "Un precio salió de su rango o se movió más de 5 %. El duelo no cuenta en tu récord."
    : "A price left its normal range or moved more than 5%. The duel does not count in your record.";
  if (winner === 3) return es
    ? "Tu apuesta es reembolsable. Si queda saldo pendiente, reclámalo en caja."
    : "Your stake is refundable. Claim any outstanding balance at the cashier.";
  if (a === 0n && b === 0n) return t("live.why.noMove");
  if (a < 0n && b < 0n) {
    if (winner === 1) return es ? "Ambos perdieron puntos, pero tú perdiste menos." : "Both lost points, but you lost fewer.";
    if (winner === 2) return es ? "Ambos perdieron puntos, pero NEXUS perdió menos." : "Both lost points, but NEXUS lost fewer.";
  }
  if (a === b) return es ? "Mismo puntaje. Recuperas tu apuesta." : "Equal scores. Your stake is returned.";
  const gap = fmtPts(a > b ? a - b : b - a);
  return `${es ? "Ventaja final" : "Winning margin"} · ${gap} pts`;
}

export function BattleResult({ duel }: { duel: Duel }) {
  const es = numLocale() === "es";
  const win = duel.winner === 1;
  const loss = duel.winner === 2;
  const label = loss ? (es ? "Ganó NEXUS" : "NEXUS won") : winnerText(duel.winner);
  return (
    <div className={`battle-result ${win ? "is-win" : loss ? "is-loss" : duel.winner === WINNER_VOID_PRICE ? "is-anomaly" : ""}`} role="status">
      <h2>{label}</h2>
      <strong>
        {win ? "+" : loss ? "−" : "±"}{fmtUsdc(win || loss ? duel.stake : 0n)} {t("live.chips")}
      </strong>
      <span>{explain(duel)}</span>
    </div>
  );
}

type Side = { lines: CardLine[]; total: bigint };

function SideBreakdown({ side, rival }: { side: Side; rival?: boolean }) {
  return (
    <table className={`battle-table ${rival ? "battle-rival" : ""}`}>
      <caption>{rival ? "NEXUS" : t("live.you")}</caption>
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
};

export function BattleSummary({ duel, me, bot, replay, matches, missing, sig, busy, onDone }: Props) {
  const es = numLocale() === "es";
  const estimated = !sig && !replay;
  return (
    <div className="battle-summary">
      {!isVoid(duel.winner) && (
        <>
          {me && bot && (
            <>
              <h3>
                {es ? "Daño por carta" : "Damage by card"}
                {estimated && <small>{es ? "Estimación" : "Estimate"}</small>}
              </h3>
              <div className="battle-tables">
                <SideBreakdown side={me} />
                <SideBreakdown side={bot} rival />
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
        {replay ? (es ? "Volver a ver" : "Replay") : t("live.newDuel")}
      </button>
    </div>
  );
}
