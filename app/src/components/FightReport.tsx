import { useEffect, useId, useMemo, useState } from "react";
import { ChartNoAxesCombined, Lightbulb, Play, SkipForward, StepForward } from "lucide-react";
import type { Move } from "../lib/arcade";
import { ASSETS } from "../lib/config";
import {
  callResult, fightReport, margin, type FightFrame, type FightReview, type FightSample, type Report,
} from "../lib/fightReport";
import { reducedMotion } from "../lib/fx";
import type { Duel } from "../lib/game";
import { getLang, numLocale, t } from "../lib/i18n";
import { marketLabel, type MarketEvent } from "../lib/marketEvents";
import { fmtMove, fmtPts } from "../lib/prices";
import { synergyName } from "../lib/synergies";
import { local as l } from "./CardView";
import { Analysis } from "./MatchReview";
import { skillName } from "./TacticsConsole";
import "../styles/fight-report.css";

type Props = {
  duel: Duel;
  review?: FightReview;
  samples?: FightSample[];
  events: MarketEvent[];
  verified: boolean;
  watch?: boolean;
  rival: string;
};
type Names = { a: string; b: string };
const sides = ["a", "b"] as const;
const time = (tick: number) => `${tick.toLocaleString(numLocale())} s`;
const points = (n: bigint) => `${fmtPts(n)} pts`;
const tone = (n: bigint) => n > 0n ? "pos" : n < 0n ? "neg" : "";
const direction = (n: number) => n > 0 ? l("↑ Up", "↑ Sube") : l("↓ Down", "↓ Baja");
const eventName = (event: MarketEvent) => marketLabel(event.kind, getLang() === "es");

function moveName(move: Move, frame: FightFrame) {
  const asset = frame.base.lines[move.index].card.asset;
  const second = move.partner == null ? undefined : frame.base.lines[move.partner]?.card.asset;
  if (move.kind === "combo" && second != null) {
    return `${l("Synergy", "Sinergia")}: ${synergyName(asset, second, getLang() === "es")} · ${ASSETS[asset]} + ${ASSETS[second]}`;
  }
  return `${skillName(move.kind)} · ${ASSETS[asset]}`;
}

function ScoreChart({ frames, index, names, replay, highlight, stepping }: {
  frames: FightFrame[]; index: number; names: Names; replay: boolean; highlight?: number; stepping: boolean;
}) {
  const id = useId();
  const current = frames[index], start = frames[0].tick, end = frames[frames.length - 1].tick;
  const values = frames.flatMap(f => [Number(f.a.total), Number(f.b.total)]);
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  const x = (tick: number) => 5 + (tick - start) / (end - start) * 390;
  const y = (v: number) => hi === lo ? 60 : 6 + (hi - v) / (hi - lo) * 108;
  const visible = replay ? frames.slice(0, index + 1) : frames;
  return <>
    <div className="fr-score" aria-live={stepping ? "polite" : "off"} aria-atomic="true">
      <span>{names.a}<b>{fmtPts(current.a.total)}</b></span>
      <strong>{time(current.tick)}</strong>
      <span>{names.b}<b>{fmtPts(current.b.total)}</b></span>
    </div>
    <div className="fr-plot">
      <div><span>{fmtPts(BigInt(hi))}</span>{lo !== hi && <span>{fmtPts(BigInt(lo))}</span>}</div>
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" role="img" aria-labelledby={id} aria-describedby={`${id}-desc`}>
        <title id={id}>{`${l("Score over time", "Evolución de puntos")} · ${time(start)} – ${time(end)}`}</title>
        <desc id={`${id}-desc`}>{names.a} ({l("solid", "línea continua")}), {names.b} ({l("dashed", "línea discontinua")}).
          {" "}{time(current.tick)}: {points(current.a.total)} / {points(current.b.total)}.
          {" "}{l("Use the slider for each observation.", "Usa el deslizador para consultar cada muestra.")}</desc>
        <path d={`M5 ${y(0)} H395`} stroke="var(--muted)" strokeDasharray="2 4"/>
        {highlight != null && <path d={`M${x(highlight)} 0 v120`} className="fr-mark"/>}
        {sides.map(side => <g key={side} className={`fr-${side}`}>
          <path className="fr-line" fill="none" vectorEffect="non-scaling-stroke" stroke="currentColor"
            d={visible.map((f, i) => {
              // A zero-length round line cap also marks isolated observations.
              const gap = !i || f.tick - visible[i - 1].tick > 1;
              return `${gap ? "M" : "L"}${x(f.tick)} ${y(Number(f[side].total))}${gap ? "h0" : ""}`;
            }).join(" ")}/>
          <circle cx={x(current.tick)} cy={y(Number(current[side].total))} r={side === "a" ? 5 : 3} fill="currentColor"/>
        </g>)}
        <path d={`M${x(current.tick)} 0 v120`} stroke="white" strokeOpacity=".6"/>
      </svg>
    </div>
  </>;
}

function DamageChart({ frame, names, combat, scale }: { frame: FightFrame; names: Names; combat?: boolean; scale: number }) {
  const [side, setSide] = useState<keyof Names>("a");
  const lines = frame[side].lines, opening = side === "a" ? frame.base.lines : lines;
  const compare = side === "a" && combat;
  const outcomes = opening.map(callResult);
  const labels = { hit: l("Hit", "Acierto"), miss: l("Miss", "Fallo"), flat: l("Flat", "Sin cambio") };
  const count = (result: string) => outcomes.filter(r => r === result).length;
  const actual = l("Damage", "Daño");
  return <div className="fr-cards">
    <h4>{l("Opening calls", "Predicciones iniciales")} · {time(frame.tick)}</h4>
    <div className="fr-tabs" role="group" aria-label={l("Team", "Equipo")}>
      {sides.map(s => <button key={s} type="button" aria-pressed={s === side} onClick={() => setSide(s)}>{names[s]}</button>)}
    </div>
    <div className="fr-counts">
      <span className="pos">{l("Hits", "Aciertos")}: {count("hit")}</span>
      <span className="neg">{l("Misses", "Fallos")}: {count("miss")}</span>
      <span>{labels.flat}: {count("flat")}</span>
    </div>
    {opening.map((line, i) => {
      const asset = ASSETS[line.card.asset], result = outcomes[i];
      const damage = lines[i].damage, pick = direction(line.pick.direction);
      const values = compare ? [line.damage, damage] : [damage];
      return <div className="fr-card" key={i}>
        <div><b>{asset} {pick}</b><span>{line.move === 0n && line.end !== line.start ?
          `${line.end > line.start ? "↑" : "↓"} <${fmtMove(1n).slice(1)}` : fmtMove(line.move)}</span>
          <b className={result === "hit" ? "pos" : result === "miss" ? "neg" : ""}>{labels[result]}</b></div>
        <div>
          {compare && <span>Base<b>{fmtPts(line.damage)}</b></span>}
          <svg viewBox="0 0 200 28" role="img" preserveAspectRatio="none"
            aria-label={`${asset} ${pick}: ${labels[result]}. ${compare ? `Base ${points(line.damage)}. ` : ""}${actual} ${points(damage)}`}>
            <path d="M100 0 v28" stroke="var(--muted)" vectorEffect="non-scaling-stroke"/>
            {values.map((v, j) => {
              const width = Number(v) * scale;
              return <rect key={j} x={100 + Math.min(0, width)} width={Math.abs(width)} rx="2"
                y={compare ? 2 + j * 14 : 7} height={compare ? 10 : 14}
                fill={compare && !j ? "var(--copy)" : v < 0n ? "var(--short)" : "var(--long)"}/>;
            })}
          </svg>
          <span>{actual}<b className={tone(damage)}>{fmtPts(damage)}</b></span>
        </div>
      </div>;
    })}
    {compare && <p>{l("Base: opening call at market prices. Damage includes skills and enemy hits.",
      "Base: predicción inicial a precios de mercado. El daño incluye habilidades y golpes rivales.")}</p>}
  </div>;
}

type Cursor = { index: number; mode: "play" | "step" | "seek" };

function Timeline({ report, names, events }: { report: Report; names: Names; events: MarketEvent[] }) {
  const { frames, moment, final, gaps, accepted, combat } = report;
  const [cursor, setCursor] = useState<Cursor>();
  const [reduce, setReduce] = useState(reducedMotion);
  const replay = !!(moment && cursor && cursor.mode !== "seek");
  const stepping = replay && (cursor?.mode === "step" || reduce);
  const first = replay ? moment.first : 0, last = replay ? moment.last : frames.length - 1;
  const index = cursor?.index ?? last, frame = frames[index];
  const windowFrames = frames.slice(first, last + 1);
  // A stable scale lets the viewer compare bar lengths across replay ticks.
  const scale = 98 / Math.max(1, ...(replay ? windowFrames : [frame]).flatMap(f =>
    [...f.base.lines, ...f.a.lines, ...f.b.lines].map(line => Math.abs(Number(line.damage)))));
  const active = events.filter(e => e.warn <= frame.tick && frame.tick < e.end).map(e =>
    e.start <= frame.tick ? eventName(e) : `${l("Next", "Próximo")}: ${eventName(e)}`);
  const move = accepted.find(m => m.frame === frame.tick);
  if (move) active.push(moveName(move, frame));
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const change = () => setReduce(reducedMotion());
    query?.addEventListener?.("change", change);
    return () => query?.removeEventListener?.("change", change);
  }, []);
  useEffect(() => {
    if (reduce || cursor?.mode !== "play") return;
    const timer = window.setTimeout(() => setCursor(index < last ? { index: index + 1, mode: "play" } : undefined), 450);
    return () => window.clearTimeout(timer);
  }, [reduce, cursor, index, last]);
  const seek = (i: number) => setCursor({ index: i, mode: replay ? "step" : "seek" });
  const keyFrame = moment && frames[moment.index];
  return <div className="fr-columns">
    <div className="fr-time">
      <h4>{l("Score over time", "Evolución de puntos")}</h4>
      <ScoreChart frames={windowFrames} index={index - first} names={names} replay={replay} stepping={stepping} highlight={keyFrame?.tick}/>
      <div className="fr-scrub">
        {time(frames[first].tick)}
        <input type="range" min={first} max={last} value={index} onChange={e => seek(e.target.valueAsNumber)}
          aria-label={l("Review observations", "Revisar muestras")}
          aria-valuetext={`${time(frame.tick)} · ${names.a} ${points(frame.a.total)} · ${names.b} ${points(frame.b.total)} ${active.join(", ")}`}/>
        {time(frames[last].tick)}
      </div>
      <div className="fr-context">{l("Margin", "Diferencia")} · {points(margin(frame))}
        {active.map(label => <span key={label}>{label}</span>)}</div>
      {gaps && <p>{l("Gaps mark missing observations.", "Los huecos indican muestras ausentes.")}</p>}
      {moment && keyFrame ? <div className="fr-moment">
        <b>{moment.decisive ? l("Decisive moment", "Momento decisivo") : l("Largest observed swing", "Mayor cambio observado")}
          {" · "}{time(keyFrame.tick)}</b>
        {moment.decisive && <p>{margin(keyFrame) === 0n ? l("Final tie", "Empate definitivo") :
          `${l("Lasting lead", "Ventaja definitiva")}: ${margin(keyFrame) > 0n ? names.a : names.b}`}</p>}
        <p>{names.a} · {l("Margin", "Diferencia")}: {fmtPts(margin(frames[moment.index - 1]))} → <b>{points(margin(keyFrame))}</b></p>
        <p>{l("Key card", "Carta clave")}: {names[moment.driver.side]} · <b>{ASSETS[moment.driver.asset]} {points(moment.driver.delta)}</b></p>
        <div className="fr-controls">
          <button type="button" onClick={() => setCursor(replay ? undefined : { index: moment.first, mode: reduce ? "step" : "play" })}>
            {replay ? <><SkipForward size={16} aria-hidden/>{l("Skip", "Saltar")}</> :
              <><Play size={16} aria-hidden/>{reduce ? l("Step through", "Ver por pasos") : l("Replay", "Repetir")}
                {" "}{frames[moment.first].tick}–{time(frames[moment.last].tick)}</>}
          </button>
          {stepping && <button type="button" onClick={() =>
            index < last ? seek(index + 1) : setCursor(undefined)}><StepForward size={16} aria-hidden/>
            {index < last ? l("Next", "Siguiente") : l("Finish", "Terminar")}</button>}
        </div>
      </div> : <p>{final && !gaps ? l("Tied throughout.", "Empate durante todo el combate.") :
        l("No swing recorded between consecutive samples.", "Sin cambios de ventaja entre muestras consecutivas.")}</p>}
    </div>
    <DamageChart frame={frame} names={names} combat={combat} scale={scale}/>
  </div>;
}

function recommendation(analysis: NonNullable<Report["analysis"]>, frame: FightFrame) {
  const { flips, impacts } = analysis;
  const best = flips.reduce((a, b) => a.gain >= b.gain ? a : b);
  const worst = impacts.reduce<typeof impacts[number] | undefined>((a, b) => !a || b.impact < a.impact ? b : a, undefined);
  if (worst && worst.impact < 0n && -worst.impact > best.gain) {
    const name = moveName(worst.move, frame);
    return l(`Skipping ${name} at ${time(worst.move.frame)} would have added ${points(-worst.impact)}.`,
      `Omitir ${name} en ${time(worst.move.frame)} habría sumado ${points(-worst.impact)}.`);
  }
  if (best.gain > 0n) {
    const pick = `${ASSETS[best.asset]} ${direction(best.direction)}`;
    return l(`Opening with ${pick} would have added ${points(best.gain)}.`,
      `Abrir con ${pick} habría sumado ${points(best.gain)}.`) +
      (best.dropped ? l(` Later actions ruled out: ${best.dropped}.`, ` Acciones posteriores invalidadas: ${best.dropped}.`) : "");
  }
  const good = impacts.reduce<typeof impacts[number] | undefined>((a, b) => !a || b.impact > a.impact ? b : a, undefined);
  if (good && good.impact > 0n) {
    const name = moveName(good.move, frame);
    return l(`Keep ${name} at ${time(good.move.frame)}. It added ${points(good.impact)}.`,
      `Mantén ${name} en ${time(good.move.frame)}. Sumó ${points(good.impact)}.`);
  }
  return l("Keep these opening calls for this round. No single flip improved the score.",
    "Mantén estas predicciones en esta ronda. Ningún giro inicial mejoró los puntos.");
}

function Breakdown({ report, events }: { report: Report; events: MarketEvent[] }) {
  const { analysis, frames } = report;
  const end = frames[frames.length - 1];
  return <>
    <div className="fr-ledger">
      {analysis?.passive != null && <div>
        <h4>{l("Skill impact", "Impacto de habilidades")} · {points(end.a.total - analysis.passive)}</h4>
        <p>{l("Without actions", "Sin acciones")}: {points(analysis.passive)}</p>
        {analysis.impacts.length ? <>
          <ul>{analysis.impacts.map(({ move, impact, dropped }) => <li key={move.frame}>
            <span>{time(move.frame)} · {moveName(move, end)}
              {dropped > 0 && <small>{l("Later actions ruled out", "Acciones posteriores invalidadas")}: {dropped}</small>}</span>
            <b className={tone(impact)}>{points(impact)}</b>
          </li>)}</ul>
          <p>{l("Each row compares the result with a replay omitting that action. Later moves are rechecked; impacts don’t add up.",
            "Cada fila compara el resultado con una repetición sin esa acción. Se revalidan las siguientes; los impactos no se suman.")}</p>
        </> : <p>{l("No skills used.", "No se usaron habilidades.")}</p>}
      </div>}
      {events.length > 0 && <div>
        <h4>{l("Market events", "Eventos de mercado")}</h4>
        <p>{l("Change in margin during each event", "Cambio de la diferencia durante cada evento")}</p>
        <ul>{events.map(e => {
          const from = frames.find(f => f.tick === e.start), to = frames.find(f => f.tick === e.end);
          const change = from && to ? margin(to) - margin(from) : undefined;
          return <li key={`${e.kind}-${e.start}`}><span>{e.start}–{time(e.end)} · {eventName(e)}</span>
            {change == null ? <span>{l("Missing sample", "Falta muestra")}</span> :
              <b className={tone(change)}>{points(change)}</b>}</li>;
        })}</ul>
      </div>}
    </div>
    {analysis && <div className="fr-tip"><Lightbulb size={20} aria-hidden/>
      <span><b>{l("Recommendation", "Recomendación")}</b> · {recommendation(analysis, end)}</span>
    </div>}
  </>;
}

export function FightReport({ duel, review, samples, events, verified, watch, rival }: Props) {
  const id = useId();
  const names = { a: watch ? duel.player_a.toBase58().slice(0, 5) : t("live.you"), b: rival };
  // Practice recreates the review envelope on clock ticks. Memoize the
  // simulation on its inputs, independently of language and the replay cursor.
  const report = useMemo(() => fightReport(duel, verified, review, samples), [
    review ? undefined : duel, review ? undefined : samples, review?.round, review?.hand, review?.opponent,
    review?.moves, duel.score_a, duel.score_b, duel.duration_s, duel.start_ts, duel.start_price, verified,
  ]);
  const diff = duel.score_a - duel.score_b;
  return <><section className="fight-report" aria-labelledby={id}>
    <div className="fr-heading">
      <h3 id={id}><ChartNoAxesCombined size={21} aria-hidden/>{l("Fight report", "Análisis del combate")}</h3>
      <span>{l("Final margin", "Diferencia final")} <strong className={tone(diff)}>{points(diff)}</strong></span>
    </div>
    <div className="fr-final"><span>{l("Final score", "Puntaje final")}</span>
      <b className="fr-a">{names.a} {fmtPts(duel.score_a)}</b><b className="fr-b">{rival} {fmtPts(duel.score_b)}</b>
    </div>
    {!report.final && <p className="fr-limit" role="status">
      {l("Limited analysis: final prices are missing or unverified. Only recorded samples and the official score are shown.",
        "Análisis limitado: faltan precios finales verificados. Solo se muestran las muestras registradas y el puntaje oficial.")}
    </p>}
    {report.frames.length > 1 && <Timeline key={`${duel.request_id}:${duel.start_ts}:${report.frames.length}`}
      report={report} names={names} events={events}/>}
    <Breakdown report={report} events={events}/>
  </section>
  {!watch && report.analysis && <Analysis duel={duel} flips={report.analysis.flips} rival={rival}/>}
  </>;
}
