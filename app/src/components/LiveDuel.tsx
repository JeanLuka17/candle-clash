import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import {
  DUEL_PENDING_VRF, DUEL_RESOLVED, DUEL_RUNNING, isVoid, SETTLE_GRACE_S, STALE_DUEL_S, VRF_TIMEOUT_S,
} from "../lib/config";
import { confetti, shake, sfx } from "../lib/fx";
import { numLocale, t } from "../lib/i18n";
import type { Duel } from "../lib/game";
import { fetchPrices, findEndPrices, MAX_QUOTE_AGE_S, scoreSide, toNumber } from "../lib/prices";
import { BattleHud, BattleFeed } from "./BattleHud";
import { BattleDeck } from "./BattleDeck";
import { BattleResult, BattleSummary } from "./BattleResult";
import "../styles/battle.css";

/** In asset order. Raw oracle integers for scoring; seconds and decimal prices for charts. */
export type BattleReplay = { prices: bigint[]; history: { t: number; p: number }[][]; publishTime?: number };

type Props = {
  duel: Duel;
  now: number;
  busy: string | null;
  onCancel: () => void;
  onSettle: () => void;
  onExpire: () => void;
  onDone: () => void;
  replay?: BattleReplay;
};

type Settlement = { prices: bigint[]; sig: string } | "missing" | null;

export function LiveDuel(props: Props) {
  const key = props.duel.request_id.toString();
  // A replay uses the historical stream and never mounts the oracle or log search.
  return props.replay
    ? <Battle key={key} {...props} data={props.replay} />
    : <LiveSession key={`${key}:${props.duel.start_ts}`} {...props} />;
}

function LiveSession(props: Props) {
  const { duel, now } = props;
  const end = duel.start_ts + duel.duration_s;
  const running = duel.status === DUEL_RUNNING;
  const left = Math.ceil(end - now);
  const active = running && left > 0;
  const resolved = duel.status === DUEL_RESOLVED;
  const [data, setData] = useState<BattleReplay>(() => ({
    prices: [],
    history: duel.start_price.map((p, a) => p > 0n ? [{ t: duel.start_ts, p: toNumber(p, a) }] : []),
  }));
  const [final, setFinal] = useState<Settlement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // App refreshes the duel object every 1.5 s. Keep in-flight requests across refreshes.
  const current = useRef(duel);
  current.current = duel;

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      const start = Date.now();
      try {
        const { prices, publishTime } = await fetchPrices();
        if (stopped) return;
        const time = Math.min(Date.now() / 1000, end);
        setData(({ history }) => ({
          prices, publishTime,
          history: history.map((pts, a) => [...pts, { t: time, p: toNumber(prices[a], a) }]),
        }));
      } catch (e) {
        console.warn("prices", e);
      }
      if (!stopped) timer = setTimeout(tick, Math.max(0, 1000 - (Date.now() - start)));
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, end]);

  useEffect(() => {
    if (!resolved || isVoid(duel.winner)) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function lookup(attempt: number) {
      if (stopped) return;
      const result = await findEndPrices(current.current).catch(() => null);
      if (stopped) return;
      if (result) {
        setFinal(result);
        setData(({ history }) => ({
          prices: result.prices,
          history: history.map((pts, a) => [
            ...pts.filter((pt) => pt.t < end),
            { t: end, p: toNumber(result.prices[a], a) },
          ]),
        }));
      } else if (attempt < 8) timer = setTimeout(() => lookup(attempt + 1), 1500);
      else setFinal("missing");
    }
    lookup(1);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [resolved, duel.winner, end]);

  const sawRunning = useRef(false);
  useEffect(() => {
    if (running) sawRunning.current = true;
    if (running && left > 0 && left <= 5) sfx.tick(left === 1);
  }, [running, left]);
  useEffect(() => {
    if (!resolved || !sawRunning.current) return;
    sawRunning.current = false;
    if (duel.winner === 1) {
      sfx.win();
      confetti();
    } else if (duel.winner === 2) {
      sfx.lose();
      shake(panel.current);
    }
  }, [resolved, duel.winner]);

  return <div ref={panel}><Battle {...props} data={data} final={final} /></div>;
}

function Battle({ data, final, ...props }: Props & { data: BattleReplay; final?: Settlement }) {
  const { duel, now, replay, busy, onDone } = props;
  const pending = duel.status === DUEL_PENDING_VRF;
  const resolved = duel.status === DUEL_RESOLVED;
  const voided = resolved && isVoid(duel.winner);
  const left = Math.ceil(duel.start_ts + duel.duration_s - now);
  const settling = duel.status === DUEL_RUNNING && left <= 0;
  const delayed = !replay && duel.status === DUEL_RUNNING && left > 0 &&
    now - (data.publishTime ?? duel.start_ts) > MAX_QUOTE_AGE_S;
  const started = !pending && duel.start_price.length > 0 && duel.start_price.every((p) => p > 0n);
  const ready = started && !voided && data.prices.length === duel.start_price.length;
  const me = ready ? scoreSide(duel.cards_a, duel.deck_a, duel.start_price, data.prices) : null;
  const bot = ready ? scoreSide(duel.cards_b, duel.deck_b, duel.start_price, data.prices) : null;
  const a = resolved ? duel.score_a : me?.total ?? 0n;
  const b = resolved ? duel.score_b : bot?.total ?? 0n;
  const exact = !!replay || (!!final && final !== "missing");
  const matches = me?.total === a && bot?.total === b;
  // Award one MVP on the winning team, even when both players played the same card.
  const winners = duel.winner === 1 ? me : duel.winner === 2 ? bot : null;
  const mvp = resolved && exact && matches && winners
    ? winners.lines.reduce((best, line) => line.damage > best.damage ? line : best)
    : null;
  const hud = { duel, now, a, b, left, replay: !!replay };

  return (
    <section className="battle" data-tour="live">
      <div className={`battle-field ${!resolved && !pending && left > 0 && left <= 10 ? "is-clutch" : ""}`}>
        <BattleHud {...hud} />
        {resolved && <BattleResult duel={duel} />}
        {!replay && (pending || settling) && <PendingControls {...props} />}
        <div className="battle-board">
          <BattleDeck duel={duel} history={data.history} lines={me?.lines} mvp={mvp} now={now} />
          <div className="battle-vs" aria-hidden><span>{t("live.you")}</span><b>VS</b><span>NEXUS</span></div>
          <BattleDeck duel={duel} history={data.history} lines={bot?.lines} mvp={mvp} now={now} rival hidden={!started} />
        </div>
        <BattleFeed {...hud} delayed={delayed} estimates={resolved && ready && !exact} />
      </div>
      {resolved && (
        <BattleSummary
          duel={duel} me={me} bot={bot} matches={matches} replay={!!replay}
          sig={final && final !== "missing" ? final.sig : null} missing={final === "missing"}
          busy={!!busy} onDone={onDone}
        />
      )}
    </section>
  );
}

function PendingControls({ duel, now, busy, onCancel, onSettle, onExpire }: Props) {
  const es = numLocale() === "es";
  const vrf = duel.status === DUEL_PENDING_VRF;
  const elapsed = Math.max(0, Math.floor(now - duel.start_ts - (vrf ? 0 : duel.duration_s)));
  const late = !vrf && elapsed > SETTLE_GRACE_S;
  const disabled = !!busy;
  const working = busy === "settle" || busy === "cancel-duel" || busy === "expire";
  let message = t("live.settling");
  if (vrf) {
    message = elapsed < VRF_TIMEOUT_S
      ? (es ? "Barajando el mazo de NEXUS" : "Shuffling NEXUS’s deck") + ` · VRF ${elapsed} s`
      : es ? "El VRF sigue pendiente. Puedes cancelar y recuperar tu apuesta." : "VRF still pending. You can cancel for a refund.";
  } else if (late) {
    message = es ? "Plazo agotado. Liquidar ahora anula el duelo y devuelve tu apuesta." : "Time expired. Settling now voids the duel and refunds your stake.";
  }
  if (working) message = es ? "Confirmando la transacción…" : "Confirming transaction…";
  return (
    <div className="battle-controls" aria-busy={working}>
      <span role="status">
        {(working || (vrf ? elapsed < VRF_TIMEOUT_S : !late)) && <LoaderCircle size={16} aria-hidden />}
        {message}
      </span>
      {vrf && elapsed >= VRF_TIMEOUT_S && (
        <button type="button" className="btn btn--primary" disabled={disabled} onClick={onCancel}>
          {es ? "Cancelar y reembolsar" : "Cancel & refund"}
        </button>
      )}
      {!vrf && elapsed >= 3 && (
        <button type="button" className="btn btn--primary" disabled={disabled} onClick={onSettle}>
          {t("live.settleManual")}
        </button>
      )}
      {elapsed >= STALE_DUEL_S && (
        <button type="button" className="btn btn--ghost" disabled={disabled} onClick={onExpire}>
          {es ? "Expirar y reclamar" : "Expire & claim"}
        </button>
      )}
    </div>
  );
}
