import { CardView } from "./CardView";
import {
  ASSETS,
  DIRECTION_LONG,
  DUEL_PENDING_VRF,
  DUEL_RESOLVED,
  DUEL_RUNNING,
  SETTLE_GRACE_S,
  VRF_TIMEOUT_S,
  WINNER,
} from "../lib/config";
import type { Duel } from "../lib/game";

type Props = {
  duel: Duel;
  now: number;
  busy: string | null;
  chipsBefore: bigint | null;
  chipsNow: bigint;
  onCancel: () => void;
  onSettle: () => void;
  onDone: () => void;
};

const EXPONENTS = [-8, -8, -8, -10, -10];
const fmtPrice = (raw: bigint, asset: number) => {
  const v = Number(raw) * 10 ** EXPONENTS[asset];
  return v >= 1 ? v.toLocaleString("es", { maximumFractionDigits: 2 }) : v.toPrecision(4);
};
const bps = (v: bigint) => `${Number(v) >= 0 ? "+" : ""}${(Number(v) / 100).toFixed(2)}%`;

/**
 * Minimal state of the current duel (the live screen with charts comes on Day 5).
 */
export function DuelStatus({ duel, now, busy, chipsBefore, chipsNow, onCancel, onSettle, onDone }: Props) {
  const end = duel.start_ts + duel.duration_s;
  const side = (cards: Duel["cards_a"], deck: Duel["deck_a"], hidden: boolean) => (
    <div className="duel-side__cards">
      {cards.map((c, i) => (
        <div key={i} className="duel-card">
          <CardView card={c} size="sm" faceDown={hidden} />
          {!hidden && (
            <span className={`dir-tag ${deck[i].direction === DIRECTION_LONG ? "is-long" : "is-short"}`}>
              {deck[i].direction === DIRECTION_LONG ? "▲ LONG" : "▼ SHORT"}
            </span>
          )}
        </div>
      ))}
    </div>
  );

  let headline: string;
  let detail: React.ReactNode = null;
  if (duel.status === DUEL_PENDING_VRF) {
    const wait = now - duel.start_ts;
    headline = "Esperando el mazo del bot (VRF)…";
    detail =
      wait >= VRF_TIMEOUT_S ? (
        <button className="btn btn--ghost" onClick={onCancel} disabled={!!busy}>
          El VRF no llegó: cancelar y reembolsar
        </button>
      ) : (
        <span className="muted">{wait} s</span>
      );
  } else if (duel.status === DUEL_RUNNING) {
    const left = end - now;
    if (left > 0) {
      headline = `Duelo en curso · ${left} s`;
      detail = <div className="bar"><div className="bar__fill" style={{ width: `${(100 * (duel.duration_s - left)) / duel.duration_s}%` }} /></div>;
    } else {
      headline = "Tiempo. Liquidando con el crank de MagicBlock…";
      detail =
        now - end > 3 && now - end <= SETTLE_GRACE_S ? (
          <button className="btn btn--ghost" onClick={onSettle} disabled={!!busy}>
            Liquidar manualmente
          </button>
        ) : null;
    }
  } else if (duel.status === DUEL_RESOLVED) {
    headline = WINNER[duel.winner] ?? "Resuelto";
    const delta = chipsBefore !== null ? chipsNow - chipsBefore : null;
    detail = (
      <div className="result">
        <span>
          Tú {bps(duel.score_a)} · Bot {bps(duel.score_b)}
        </span>
        {delta !== null && (
          <span className={delta > 0n ? "pos" : delta < 0n ? "neg" : ""}>
            {delta > 0n ? "+" : ""}
            {delta.toString()} fichas
          </span>
        )}
        <button className="btn btn--primary" onClick={onDone}>
          Nuevo duelo
        </button>
      </div>
    );
  } else {
    headline = "Duelo";
  }

  const outcome = duel.status === DUEL_RESOLVED ? `is-w${duel.winner}` : "";
  return (
    <section className={`panel duel-status ${outcome}`}>
      <div className="panel__head">
        <div>
          <h2>{headline}</h2>
          <p className="muted">Stake {duel.stake.toString()} fichas por lado · la pantalla en vivo llega mañana</p>
        </div>
        {detail}
      </div>
      <div className="duel-sides">
        <div className="duel-side">
          <h4>Tú</h4>
          {side(duel.cards_a, duel.deck_a, false)}
        </div>
        <div className="duel-vs">VS</div>
        <div className="duel-side">
          <h4>Bot</h4>
          {side(duel.cards_b, duel.deck_b, duel.status === DUEL_PENDING_VRF)}
        </div>
      </div>
      {duel.status !== DUEL_PENDING_VRF && (
        <p className="muted small prices">
          Precios de inicio:{" "}
          {duel.start_price.map((p, i) => `${ASSETS[i]} ${fmtPrice(p, i)}`).join(" · ")}
        </p>
      )}
    </section>
  );
}
