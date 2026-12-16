import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CardView } from "./CardView";
import {
  ASSETS,
  DECK_SIZE,
  MAX_CARDS,
  NO_DUEL,
  PACK_PRICE,
  PACK_SIZE,
  SELL_PRICE_BY_RARITY,
  VRF_TIMEOUT_S,
  fmtUsdc,
} from "../lib/config";
import { reducedMotion, sfx } from "../lib/fx";
import { rarityName, t } from "../lib/i18n";
import type { Card, Player } from "../lib/game";

type Props = {
  player: Player;
  /** cUSDC on the table (ER). */
  table: bigint;
  busy: string | null;
  now: number;
  onOpenPack: () => Promise<Card[] | null>;
  onCancelPack: () => void;
  onSellCard: (idx: number) => Promise<unknown>;
};

const sellPrice = (c: Card) => fmtUsdc(SELL_PRICE_BY_RARITY[c.rarity] ?? 0n);
const cardName = (c: Card) => `${ASSETS[c.asset]} ${rarityName(c.rarity)}`;

export function Collection({ player, table, busy, now, onOpenPack, onCancelPack, onSellCard }: Props) {
  const [reveal, setReveal] = useState<Card[] | null>(null);
  const [flipped, setFlipped] = useState(0);
  /** waiting: the pack shakes while the VRF callback is on its way; burst: it opens. */
  const [stage, setStage] = useState<"idle" | "waiting" | "burst" | "cards">("idle");
  const flippedRef = useRef(0);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clearTimers, []);
  const [selling, setSelling] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);

  const full = player.card_count + PACK_SIZE > MAX_CARDS;
  const poor = table < PACK_PRICE;
  const packWaitS = now - player.pack_requested_at;
  const opening = busy === "pack";
  const inDuel = player.active_slot !== NO_DUEL;
  const tooFew = player.card_count <= DECK_SIZE;
  const canSell = !inDuel && !tooFew;

  /** Turns cards up to `n`, with one sound for the rarest newly shown card. */
  const flipTo = (cards: Card[], n: number) => {
    if (n <= flippedRef.current) return;
    const rarest = Math.max(...cards.slice(flippedRef.current, n).map((c) => c.rarity));
    flippedRef.current = n;
    setFlipped(n);
    sfx.reveal(rarest);
  };

  // The animation starts once the cards are known: it never delays the transaction.
  const open = async () => {
    clearTimers();
    flippedRef.current = 0;
    setFlipped(0);
    setReveal(null);
    setStage("waiting");
    const cards = await onOpenPack();
    if (!cards) return setStage("idle");
    const burst = reducedMotion() ? 0 : 450;
    sfx.pack();
    setStage("burst");
    later(() => {
      setReveal(cards);
      setStage("cards");
    }, burst);
    cards.forEach((_, i) => later(() => flipTo(cards, i + 1), burst + 550 + i * 650));
  };

  const closeReveal = () => {
    clearTimers();
    setReveal(null);
    setStage("idle");
  };

  const sell = async (idx: number) => {
    await onSellCard(idx);
    setConfirm(null);
  };

  const prices = SELL_PRICE_BY_RARITY.map((p, r) => `${rarityName(r)} ${fmtUsdc(p)}`).join(" · ");

  return (
    <section className="panel">
      <div className="panel__head">
        <div>
          <h2>{t("col.title")}</h2>
          <p className="muted">{t("col.sub", { n: player.card_count, max: MAX_CARDS })}</p>
        </div>
        <div className="pack-actions">
          <button
            className="btn btn--primary"
            onClick={open}
            disabled={!!busy || full || poor || player.pending_pack}
            data-tour="pack"
          >
            {opening ? t("col.opening") : t("col.open", { price: fmtUsdc(PACK_PRICE) })}
          </button>
          <button
            className={`btn ${selling ? "btn--primary" : "btn--ghost"} ${full && !selling ? "is-attention" : ""}`}
            onClick={() => setSelling((v) => !v)}
            disabled={!!busy && !selling}
          >
            {selling ? t("col.sellDone") : t("col.sellMode")}
          </button>
          {full && <span className="hint">{t("col.full")}</span>}
          {!full && poor && <span className="hint">{t("col.poor")}</span>}
        </div>
      </div>

      {selling && (
        <div className="notice sell-notice">
          {inDuel ? t("col.sellDuel") : tooFew ? t("col.sellMin", { n: DECK_SIZE }) : t("col.sellHint", { prices })}
        </div>
      )}

      {player.pending_pack && !opening && (
        <div className="notice">
          {t("col.pending", { s: Math.max(0, packWaitS) })}
          {packWaitS >= VRF_TIMEOUT_S ? (
            <button className="btn btn--ghost" onClick={onCancelPack} disabled={!!busy}>
              {t("col.refund", { price: fmtUsdc(PACK_PRICE) })}
            </button>
          ) : (
            <span className="muted">{t("col.refundLater", { s: VRF_TIMEOUT_S })}</span>
          )}
        </div>
      )}

      <div className={`grid ${selling ? "is-selling" : ""}`}>
        {player.cards.map((c, i) => (
          <CardView
            key={i}
            card={c}
            badge={selling && canSell ? t("col.sellBadge", { amount: sellPrice(c) }) : undefined}
            disabled={selling && !canSell}
            onClick={selling && canSell && !busy ? () => setConfirm(i) : undefined}
          />
        ))}
        {Array.from({ length: MAX_CARDS - player.card_count }, (_, i) => (
          <div key={`e${i}`} className="card-slot" />
        ))}
      </div>

      {confirm !== null && player.cards[confirm] && (
        <div className="modal" role="dialog" aria-label={t("col.sellMode")}>
          <div className="modal__box sell-confirm">
            <CardView card={player.cards[confirm]} size="sm" />
            <p>{t("col.sellConfirm", { card: cardName(player.cards[confirm]), amount: sellPrice(player.cards[confirm]) })}</p>
            <div className="sell-confirm__actions">
              <button className="btn btn--ghost" onClick={() => setConfirm(null)} disabled={busy === "sell"}>
                {t("col.sellNo")}
              </button>
              <button className="btn btn--primary" onClick={() => sell(confirm)} disabled={!!busy}>
                {busy === "sell" ? t("col.selling") : t("col.sellYes")}
              </button>
            </div>
          </div>
        </div>
      )}

      {(stage === "waiting" || stage === "burst") && (
        <div className="modal" role="dialog" aria-label={t("fx.packWaiting")}>
          <div className="modal__box reveal">
            <div className={`pack ${stage === "burst" ? "is-burst" : "is-shaking"}`} aria-hidden>
              <span className="pack__flap" />
              <span className="pack__logo">
                <span />
                <span />
                <span />
              </span>
              <span className="pack__name">Candle Clash</span>
            </div>
            <p className="muted" aria-live="polite">
              {t("fx.packWaiting")}
            </p>
          </div>
        </div>
      )}

      {reveal && stage === "cards" && (
        <div className="modal" role="dialog" aria-label={t("col.revealTitle")}>
          <div className="modal__box reveal">
            <h3>{t("col.revealTitle")}</h3>
            <p className="muted">{t("col.revealSub")}</p>
            <div className="reveal__cards">
              {reveal.map((c, i) => (
                <div key={i} className={`reveal__slot glow-r${c.rarity} ${i < flipped ? "is-shown" : ""}`}>
                  <CardView card={c} faceDown={i >= flipped} />
                  {i < flipped && c.rarity === 3 && (
                    <span className="sparkles" aria-hidden>
                      {Array.from({ length: 8 }, (_, k) => (
                        <span key={k} style={{ "--k": k } as CSSProperties} />
                      ))}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <button
              className="btn btn--primary"
              onClick={() => (flipped < reveal.length ? flipTo(reveal, reveal.length) : closeReveal())}
            >
              {flipped < reveal.length ? t("col.revealAll") : t("col.toCollection")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
