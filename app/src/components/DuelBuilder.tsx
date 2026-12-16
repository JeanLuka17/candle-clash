import { useMemo, useState } from "react";
import { CardView } from "./CardView";
import {
  ASSETS,
  DECK_SIZE,
  DIRECTION_LONG,
  DIRECTION_SHORT,
  MAX_STAKE,
  MIN_STAKE,
  fmtUsdc,
  parseUsdc,
} from "../lib/config";
import type { Pick, Player } from "../lib/game";
import { t } from "../lib/i18n";

type Props = {
  player: Player;
  /** cUSDC on the table (ER). */
  table: bigint;
  /** What the session key may still spend. */
  allowance: bigint;
  /** What the table vault can still cover (balance minus 2x the stakes in play); null = unknown. */
  vaultFree: bigint | null;
  busy: string | null;
  onStart: (picks: Pick[], stake: bigint) => void;
};

export function DuelBuilder({ player, table, allowance, vaultFree, busy, onStart }: Props) {
  // Ordered picks: card index -> direction.
  const [picks, setPicks] = useState<Pick[]>([]);
  const [stakeText, setStakeText] = useState("5");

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

  const stake = parseUsdc(stakeText) ?? 0n;
  const maxStake = useMemo(
    () => [table, allowance, MAX_STAKE, vaultFree ?? MAX_STAKE].reduce((a, b) => (b < a ? b : a)),
    [table, allowance, vaultFree],
  );
  const stakeError =
    stake < MIN_STAKE || stake > MAX_STAKE
      ? t("duel.errStake", { min: fmtUsdc(MIN_STAKE), max: fmtUsdc(MAX_STAKE) })
      : stake > table
        ? t("duel.errChips")
        : vaultFree !== null && stake > vaultFree
          ? t("duel.errReserve")
          : stake > allowance
            ? t("err.allowance")
            : null;
  const ready = picks.length === DECK_SIZE && !stakeError;

  return (
    <section className="panel">
      <div className="panel__head">
        <div>
          <h2>{t("duel.title")}</h2>
          <p className="muted">{t("duel.sub", { n: DECK_SIZE })}</p>
        </div>
      </div>

      <div className="builder">
        <div className="builder__deck">
          {Array.from({ length: DECK_SIZE }, (_, i) => {
            const p = picks[i];
            if (!p)
              return (
                <div key={i} className="deck-slot">
                  <span className="muted">{t("duel.slot", { n: i + 1 })}</span>
                </div>
              );
            const card = player.cards[p.card_idx];
            return (
              <div key={i} className="deck-slot is-filled">
                <CardView card={card} size="sm" onClick={() => toggle(p.card_idx)} badge={t("duel.remove")} />
                <div className="dir-toggle" role="group" aria-label={t("duel.direction", { asset: ASSETS[card.asset] })}>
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
          <label htmlFor="stake">{t("duel.stake")}</label>
          <div className="stake-row">
            <input
              id="stake"
              inputMode="decimal"
              value={stakeText}
              onChange={(e) => setStakeText(e.target.value.replace(/[^\d.,]/g, ""))}
            />
            {["1", "5", "10"].map((v) => (
              <button key={v} className="chip-btn" onClick={() => setStakeText(v)}>
                {v}
              </button>
            ))}
            <button className="chip-btn" onClick={() => setStakeText((Number(maxStake) / 1e6).toString())}>
              {t("duel.max")}
            </button>
          </div>
          <p className="muted small">
            {t("duel.payout", { win: fmtUsdc(stake * 2n), reserve: vaultFree !== null ? fmtUsdc(vaultFree) : "…" })}
          </p>
          {stakeError && stakeText !== "" && <p className="warn small">{stakeError}</p>}
          <button
            className="btn btn--primary btn--lg"
            disabled={!ready || !!busy}
            onClick={() => onStart(picks, stake)}
          >
            {busy === "duel" ? t("duel.busy") : t("duel.go")}
          </button>
        </div>
      </div>

      <h3 className="section-title">{t("duel.yourCollection")}</h3>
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
