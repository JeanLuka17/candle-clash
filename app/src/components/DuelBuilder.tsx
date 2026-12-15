import { useMemo, useState } from "react";
import { CardView } from "./CardView";
import { ASSETS, DECK_SIZE, DIRECTION_LONG, DIRECTION_SHORT } from "../lib/config";
import type { Pick, Player } from "../lib/game";

type Props = {
  player: Player;
  botReserve: bigint | null;
  busy: string | null;
  onStart: (picks: Pick[], stake: bigint) => void;
};

export function DuelBuilder({ player, botReserve, busy, onStart }: Props) {
  // Ordered picks: card index -> direction.
  const [picks, setPicks] = useState<Pick[]>([]);
  const [stakeText, setStakeText] = useState("50");

  const toggle = (idx: number) =>
    setPicks((p) =>
      p.some((x) => x.card_idx === idx)
        ? p.filter((x) => x.card_idx !== idx)
        : p.length < DECK_SIZE
          ? [...p, { card_idx: idx, direction: DIRECTION_LONG }]
          : p,
    );
  const setDir = (idx: number, direction: number) =>
    setPicks((p) => p.map((x) => (x.card_idx === idx ? { ...x, direction } : x)));

  const stake = /^\d+$/.test(stakeText) ? BigInt(stakeText) : 0n;
  const maxStake = useMemo(() => {
    const r = botReserve ?? player.chips;
    return player.chips < r ? player.chips : r;
  }, [player.chips, botReserve]);
  const stakeError =
    stake <= 0n
      ? "El stake debe ser mayor que 0"
      : stake > player.chips
        ? "No tienes tantas fichas"
        : botReserve !== null && stake > botReserve
          ? "La reserva del bot no alcanza"
          : null;
  const ready = picks.length === DECK_SIZE && !stakeError;

  return (
    <section className="panel">
      <div className="panel__head">
        <div>
          <h2>Armar duelo vs bot</h2>
          <p className="muted">
            Elige {DECK_SIZE} cartas y apuesta si cada activo sube (LONG) o baja (SHORT) en los próximos 60 s. El
            bot recibe un mazo al azar (VRF).
          </p>
        </div>
      </div>

      <div className="builder">
        <div className="builder__deck">
          {Array.from({ length: DECK_SIZE }, (_, i) => {
            const p = picks[i];
            if (!p)
              return (
                <div key={i} className="deck-slot">
                  <span className="muted">Carta {i + 1}</span>
                </div>
              );
            const card = player.cards[p.card_idx];
            return (
              <div key={i} className="deck-slot is-filled">
                <CardView card={card} size="sm" onClick={() => toggle(p.card_idx)} badge="quitar" />
                <div className="dir-toggle" role="group" aria-label={`Dirección ${ASSETS[card.asset]}`}>
                  <button
                    className={`dir dir--long ${p.direction === DIRECTION_LONG ? "is-on" : ""}`}
                    onClick={() => setDir(p.card_idx, DIRECTION_LONG)}
                  >
                    ▲ LONG
                  </button>
                  <button
                    className={`dir dir--short ${p.direction === DIRECTION_SHORT ? "is-on" : ""}`}
                    onClick={() => setDir(p.card_idx, DIRECTION_SHORT)}
                  >
                    ▼ SHORT
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="builder__stake">
          <label htmlFor="stake">Stake (fichas)</label>
          <div className="stake-row">
            <input
              id="stake"
              inputMode="numeric"
              value={stakeText}
              onChange={(e) => setStakeText(e.target.value.replace(/[^\d]/g, ""))}
            />
            {[10n, 50n, 100n].map((v) => (
              <button key={v.toString()} className="chip-btn" onClick={() => setStakeText(v.toString())}>
                {v.toString()}
              </button>
            ))}
            <button className="chip-btn" onClick={() => setStakeText(maxStake.toString())}>
              máx
            </button>
          </div>
          <p className="muted small">
            Si ganas cobras {(stake * 2n).toString()} · empate: reembolso · reserva del bot:{" "}
            {botReserve?.toString() ?? "…"}
          </p>
          {stakeError && stakeText !== "" && <p className="warn small">{stakeError}</p>}
          <button
            className="btn btn--primary btn--lg"
            disabled={!ready || !!busy}
            onClick={() => onStart(picks, stake)}
          >
            {busy === "duel" ? "Pidiendo mazo del bot (VRF)…" : "¡A duelo!"}
          </button>
        </div>
      </div>

      <h3 className="section-title">Tu colección</h3>
      <div className="grid grid--sm">
        {player.cards.map((c, i) => {
          const order = picks.findIndex((p) => p.card_idx === i);
          return (
            <CardView
              key={i}
              card={c}
              size="sm"
              selected={order >= 0}
              badge={order >= 0 ? `#${order + 1}` : undefined}
              disabled={order < 0 && picks.length >= DECK_SIZE}
              onClick={() => toggle(i)}
            />
          );
        })}
      </div>
    </section>
  );
}
