import { ArrowLeft, ChartNoAxesCombined, RotateCcw, ShieldCheck, Swords, Trophy } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Rule } from "../lib/arcade";
import { setArenaMusicScene } from "../lib/fx";
import { chipNet, signedChips, virtualDollars, virtualNet } from "../lib/rewards";
import { explorerTx } from "../lib/chain";
import { ASSETS, DIRECTION_LONG, fmtPower, fmtUsdc, isVoid, WINNER_VOID_PRICE } from "../lib/config";
import type { Duel, Pick } from "../lib/game";
import { numLocale, t, tr } from "../lib/i18n";
import { fmtMove, fmtPrice, fmtPts, type CardLine } from "../lib/prices";
import { local as l } from "./CardView";
import { useProfile } from "./ProfileContext";
import { fighterArt, fighters } from "./FighterStage";
import { Portrait } from "./Graphics";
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

type ResultProps = {
  duel: Duel; player: string; rival: string; watch?: boolean; demo: boolean; arcade?: Rule;
  fighter: number; rank: number; arena: number; reward: ReactNode; extra: ReactNode;
  share: ReactNode; children: ReactNode; busy: boolean; action?: string;
  onDone: () => void; onRematch?: () => void;
};

export function BattleResult({ duel, player, rival, watch, demo, arcade, fighter, rank, arena,
  reward, extra, share, children, busy, action, onDone, onRematch }: ResultProps) {
  const { profile } = useProfile();
  const [analysis, setAnalysis] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const win = duel.winner === 1;
  const loss = duel.winner === 2;
  const voided = isVoid(duel.winner);
  const net = chipNet(duel.stake, duel.winner);
  const amount = arcade ? virtualDollars(virtualNet(arcade, duel.winner)) : signedChips(net);
  const victor = win ? player : rival;
  const title = voided ? l("Voided","Anulado") : watch && (win || loss) ? l(`${victor} won`, `Ganó ${victor}`)
    : win ? l("Victory", "Victoria") : loss ? l("Defeat", "Derrota") : l("Draw","Empate");
  const Icon = win ? Trophy : voided ? ShieldCheck : Swords;
  useEffect(() => {
    const view = panel.current;
    if (!view?.getClientRects().length || document.querySelector("dialog[open]")) return;
    view.focus({preventScroll:true});
    view.scrollIntoView({block:"start", behavior:"instant"});
  }, [analysis]);
  useEffect(() => {
    setArenaMusicScene(win ? "win" : loss ? "lose" : undefined);
    return () => setArenaMusicScene();
  }, [win, loss]);

  return <div ref={panel} className="after-fight" tabIndex={-1} role="region"
    aria-label={analysis ? l("Fight report","Análisis del combate") : title}>
    {analysis ? <>
      <button type="button" className="btn finale-back" onClick={() => setAnalysis(false)}>
        <ArrowLeft size={17}/>{l("Back to result","Volver al resultado")}
      </button>
      {children}
    </> : <>
      <div className="battle-finale" data-outcome={win ? "win" : loss ? "loss" : "neutral"}>
        <div className="finale-hero" aria-hidden>
          {!voided && <Portrait id={fighter} rank={rank} arena={arena} celebrate={win || loss}>
            <img className="fighter-skin" data-rank={rank} src={fighterArt(fighter)} alt=""/>
          </Portrait>}
          {voided ? <ShieldCheck size={124}/> : <b>{fighters[fighter]}</b>}
        </div>
        <div className="finale-main">
          <div className="finale-status" role="status">
            <span><Icon size={23}/>{watch ? l("Spectator","Espectador") : demo ? "Demo" : arcade ? "Arcade" : "Solana Devnet"}</span>
            <h2>{title}</h2>
            <p>{watch ? l(`Net for ${player}`, `Neto de ${player}`) : demo ? l("Simulated net","Neto simulado")
              : win ? l("Net gain","Ganancia neta") : loss ? l("Net loss","Pérdida neta") : l("Net result","Resultado neto")}</p>
            <strong className="finale-metric" data-wide={amount.length > 8}>{amount}</strong>
            <b>{arcade ? l("Virtual dollars · No cash value", "Dólares virtuales · Sin valor real")
              : demo ? l("Simulated cUSDC · Demo only","cUSDC simulados · Solo demo")
              : l("cUSDC · Devnet test tokens","cUSDC · Fichas de prueba de devnet")}</b>
          </div>
          {arcade ? <div className="finale-receipt">{l("Arcade net to date","Neto acumulado en Arcade")} <b>{virtualDollars(profile.arcadeNet)}</b></div>
            : <div className="finale-receipt">
              <span>{l("Stake","Apuesta")} <b>{fmtUsdc(duel.stake)} cUSDC</b></span>
              <span>{voided ? l("Refund","Reembolso") : l("Gross payout","Pago bruto")} <b>{fmtUsdc(duel.stake + net)} cUSDC</b></span>
            </div>}
          {voided && <p>{explain(duel, !!watch)}</p>}
          {reward}
          <div className="finale-actions">
            {onRematch && <button type="button" className="btn btn--primary" disabled={busy} onClick={onRematch}>
              <Swords size={18}/>{l("Rematch · review deck","Revancha · revisar mazo")}
            </button>}
            {!voided && <button type="button" className="btn finale-analyze" onClick={() => setAnalysis(true)}>
              <ChartNoAxesCombined size={18}/>{l("View analysis","Ver análisis")}
            </button>}
            <button type="button" className={`btn ${onRematch ? "btn--ghost" : "btn--primary"}`} disabled={busy} onClick={onDone}>
              {demo ? <RotateCcw size={17}/> : <ArrowLeft size={17}/>}{action ?? (demo ? l("Replay","Volver a ver") : t("live.newDuel"))}
            </button>
          </div>
          {share && <div className="finale-share">{share}</div>}
        </div>
      </div>
      {extra}
    </>}
  </div>;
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
  watch?: boolean;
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

export function BattleSummary({ duel, me, bot, replay, watch, matches, missing, sig, busy, onDone, player, rival, children, action, initial }: Props) {
  const es = numLocale() === "es";
  const estimated = !sig && !replay;
  return (
    <div className="battle-summary">
      {children}
      <p>{explain(duel, !!watch || rival !== "NEXUS")}</p>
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
