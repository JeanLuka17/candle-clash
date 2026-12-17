import { AudioLines, Coins, Crown, Hourglass, Shield, Swords, Trophy } from "lucide-react";
import { DUEL_PENDING_VRF, DUEL_RESOLVED, fmtUsdc, isVoid, VRF_TIMEOUT_S } from "../lib/config";
import type { Duel } from "../lib/game";
import { numLocale, t } from "../lib/i18n";
import { fmtPts } from "../lib/prices";

type Props = { duel: Duel; left: number; now: number; a: bigint; b: bigint; replay: boolean };

function Fighter({ rival, score, energy }: { rival?: boolean; score: bigint; energy: number }) {
  const leading = energy > 0.5;
  const value = fmtPts(score);
  return (
    <div className={`battle-fighter ${rival ? "battle-rival" : ""} ${leading ? "is-ahead" : ""}`}>
      <div className="battle-portrait" aria-hidden>
        {rival ? <img src="/art/nexus.webp" alt="" /> : <Swords strokeWidth={1.6} />}
      </div>
      <div className="battle-readout">
        <div className="battle-name">
          {rival ? "NEXUS" : t("live.you")}
          {leading && <Crown size={16} fill="currentColor" aria-hidden />}
        </div>
        <strong className={`battle-value ${value.length > 7 ? "is-wide" : ""}`}>{value}</strong>
        <div className="battle-energy" aria-hidden><i style={{ transform: `scaleX(${energy})` }} /></div>
      </div>
    </div>
  );
}

export function BattleHud({ duel, now, left, a, b }: Props) {
  const pending = duel.status === DUEL_PENDING_VRF;
  const resolved = duel.status === DUEL_RESOLVED;
  const seconds = Math.max(0, left);
  const remaining = pending
    ? 1 - (now - duel.start_ts) / VRF_TIMEOUT_S
    : resolved ? 1 : seconds / Math.max(1, duel.duration_s);
  // Relative advantage stays meaningful even when both decks have negative scores.
  const energy = 0.5 + 0.45 * Number(a - b) / Math.max(500, Math.abs(Number(a)) + Math.abs(Number(b)));
  const Icon = isVoid(duel.winner) ? Shield : duel.winner === 0 ? Swords : Trophy;
  return (
    <header className="battle-hud">
      <Fighter score={a} energy={energy} />
      <div className={`battle-clock ${resolved ? "is-done" : ""}`}>
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="48" strokeDasharray="1 4.027" />
          <circle cx="50" cy="50" r="43" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - Math.max(0, Math.min(1, remaining))} />
        </svg>
        {resolved ? <Icon aria-hidden /> : pending ? <Hourglass aria-hidden /> : (
          <span role="timer" key={seconds <= 10 ? seconds : "time"}>{seconds}<small>s</small></span>
        )}
      </div>
      <Fighter rival score={b} energy={1 - energy} />
    </header>
  );
}

function transmission({ duel, a, b, left }: Props) {
  const es = numLocale() === "es";
  if (duel.status === DUEL_PENDING_VRF) return es ? "Preparando mi mazo…" : "Loading my deck…";
  if (duel.status === DUEL_RESOLVED) {
    if (duel.winner === 1) return es ? "Bien jugado. Quiero la revancha." : "Well played. I want a rematch.";
    if (duel.winner === 2) return es ? "Ya conozco tus jugadas." : "I know your moves now.";
    return es ? "Nos queda un duelo pendiente." : "We have unfinished business.";
  }
  if (left <= 0) return es ? "Veamos el resultado." : "Let’s see the verdict.";
  if (a === b) return es ? "Una vela puede cambiarlo todo." : "One candle can change everything.";
  if (left <= 10) {
    return a > b
      ? es ? "Aún puedo remontar." : "I can still turn this around."
      : es ? "Se te acaba el tiempo." : "You’re running out of time.";
  }
  if (a > b) return es ? "Vas por delante… por ahora." : "You’re ahead… for now.";
  return es ? "¿Puedes seguir mi ritmo?" : "Can you keep up?";
}

export function BattleFeed(props: Props & { estimates: boolean; delayed: boolean }) {
  const { duel, replay, left } = props;
  const es = numLocale() === "es";
  const done = duel.status === DUEL_RESOLVED;
  const label = replay ? (es ? "Repetición" : "Replay")
    : props.delayed ? (es ? "Precios atrasados" : "Quotes delayed")
    : props.estimates ? (es ? "Cartas · estimación" : "Cards · estimated")
    : done ? "Final"
    : duel.status === DUEL_PENDING_VRF ? "VRF"
    : left <= 0 ? (es ? "Cierre" : "Closing")
    : es ? "En vivo · estimado" : "Live · estimated";
  const line = transmission(props);
  return (
    <footer className="battle-feed">
      <span className="battle-status"><i />{label}</span>
      <span className="battle-comms">
        <AudioLines size={18} aria-hidden /><b>NEXUS</b><span key={line}>{line}</span>
      </span>
      <span className="battle-stake">
        <Coins size={15} aria-hidden />{es ? "Apuesta" : "Stake"} <b>{fmtUsdc(duel.stake)} {t("live.chips")}</b>
      </span>
    </footer>
  );
}
