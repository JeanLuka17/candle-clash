import { useLayoutEffect, useRef, useState } from "react";
import {
  Bot, Coins, Layers, LoaderCircle, Plus, RotateCcw, Swords, Timer, TrendingDown, TrendingUp, Trophy,
} from "lucide-react";
import { CardView } from "./CardView";
import { useProfile } from "./ProfileContext";
import { MarketIntel } from "./MarketIntel";
import { restoreDeck, snapshotDeck, type SavedCard } from "../lib/progress";
import {
  ASSETS,
  CUSDC,
  DECK_SIZE,
  DIRECTION_LONG,
  DIRECTION_SHORT,
  DUEL_DURATION_S,
  MAX_STAKE,
  MIN_STAKE,
  fmtUsdc,
  parseUsdc,
} from "../lib/config";
import type { Pick, Player } from "../lib/game";
import { reducedMotion, sfx } from "../lib/fx";
import { numLocale, t } from "../lib/i18n";
import "../styles/lobby.css";

type Props = {
  player: Player;
  /** cUSDC on the table (ER). */
  table: bigint;
  /** Unreserved balance after duel payouts, owed stakes and pending packs; null = unknown. */
  vaultFree: bigint | null;
  busy: string | null;
  onStart: (picks: Pick[], stake: bigint) => void;
  rematch?: SavedCard[];
  rematchStake?: bigint;
};

export function DuelBuilder({ player, table, vaultFree, busy, onStart, rematch, rematchStake }: Props) {
  const es = numLocale() === "es";
  const starting = busy === "duel";
  const { profile, update } = useProfile();
  const [picks, setPicks] = useState<Pick[]>(() => rematch ? restoreDeck(rematch, player.cards) : []);
  const [stakeText, setStakeText] = useState(rematchStake ? fmtUsdc(rematchStake) : "5");
  const hand = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const origin = useRef<DOMRect | null>(null);

  const toggle = (idx: number) => {
    sfx.tap();
    if (picks.some((p) => p.card_idx === idx)) {
      setPicks(picks.filter((p) => p.card_idx !== idx));
    } else if (picks.length < DECK_SIZE) {
      origin.current = hand.current?.children[idx]?.getBoundingClientRect() ?? null;
      setPicks([...picks, { card_idx: idx, direction: DIRECTION_LONG }]);
    }
  };

  // Animate the destination itself so rapid picks need no clones, timers or cleanup.
  useLayoutEffect(() => {
    const from = origin.current;
    origin.current = null;
    if (!from || reducedMotion()) return;
    const slot = deck.current?.children[picks.length - 1]?.firstElementChild;
    if (!slot?.animate) return;
    const to = slot.getBoundingClientRect();
    if (!to.width) return;
    const x = from.left - to.left + (from.width - to.width) / 2;
    const y = from.top - to.top + (from.height - to.height) / 2;
    slot.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}) rotate(-7deg)`, opacity: 0.7, zIndex: 5 },
        { transform: "translateY(-6px) scale(1.05) rotate(2deg)", opacity: 1, zIndex: 5, offset: 0.8 },
        { transform: "none", zIndex: 5 },
      ],
      { duration: 420, easing: "cubic-bezier(.22,.68,.28,1)" },
    );
  }, [picks]);

  const browse = () => {
    sfx.tap();
    const next = hand.current?.querySelector<HTMLButtonElement>(".card:not(.is-selected):enabled");
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  };

  const stake = parseUsdc(stakeText) ?? 0n;
  const maxStake = [table, MAX_STAKE, vaultFree ?? MAX_STAKE].reduce((a, b) => (b < a ? b : a));
  const stakeError =
    stake < MIN_STAKE || stake > MAX_STAKE
      ? t("duel.errStake", { min: fmtUsdc(MIN_STAKE), max: fmtUsdc(MAX_STAKE) })
      : stake > table
        ? t("duel.errChips")
        : vaultFree !== null && stake > vaultFree
          ? t("duel.errReserve")
          : null;
  const ready = picks.length === DECK_SIZE && picks.every((p) => player.cards[p.card_idx]) && !stakeError;
  const saved = snapshotDeck(picks.map(p => player.cards[p.card_idx]), picks);
  const already = profile.decks.some(d => JSON.stringify(d) === JSON.stringify(saved));

  return (
    <section className="cc-lobby cc-forge" aria-labelledby="deck-title">
      <div className="cc-assembly" data-tour="builder">
        <header className="cc-lobby-head">
          <h2 id="deck-title"><Layers aria-hidden />{es ? "Arma tu mazo" : "Build your deck"}</h2>
          <div className="cc-progress" role="status">
            {picks.length}/{DECK_SIZE}
            {Array.from({ length: DECK_SIZE }, (_, i) => (
              <i key={i} data-lit={i < picks.length} aria-hidden />
            ))}
          </div>
        </header>
        <p className="cc-guide">
          {es ? `Elige ${DECK_SIZE} cartas.` : `Pick ${DECK_SIZE} cards.`}{" "}
          <b>{es ? "LONG si sube" : "LONG for up"}</b> · <b>{es ? "SHORT si baja" : "SHORT for down"}</b>
        </p>
        <MarketIntel/>
        <div className="deck-saves">
          <button className="cc-text" disabled={starting || already || saved.length !== 3}
            onClick={() => update(p => ({...p, decks:[saved, ...p.decks].slice(0, 3)}))}>
            {already ? (es ? "★ Guardado" : "★ Saved") : (es ? "☆ Guardar mazo" : "☆ Save deck")}
          </button>
          {profile.decks.map((d,i) => {
            const match = restoreDeck(d, player.cards);
            return <span key={i}>
              <button className="cc-text" disabled={starting || match.length !== 3} onClick={() => setPicks(match)}>
                {d.map(c => ASSETS[c.asset] + (c.direction > 0 ? "↑" : "↓")).join(" ")}
              </button>
              <button className="cc-text" disabled={starting} aria-label={`${es ? "Borrar" : "Delete"} ${i+1}`}
                onClick={() => update(p => ({...p, decks:p.decks.filter((_,k) => k !== i)}))}>×</button>
            </span>;
          })}
        </div>

        <div className="cc-deck" ref={deck}>
          {Array.from({ length: DECK_SIZE }, (_, i) => {
            const p = picks[i];
            const card = p && player.cards[p.card_idx];
            const label = t("duel.slot", { n: i + 1 });
            return (
              <div className="cc-slot" key={p?.card_idx ?? `empty-${i}`}>
                <div className="cc-slot__face">
                  {card ? (
                    <CardView
                      card={card}
                      size="sm"
                      onClick={() => toggle(p.card_idx)}
                      disabled={starting}
                      badge={`× ${t("duel.remove")}`}
                    />
                  ) : (
                    <button className="cc-placeholder" data-next={i === picks.length} onClick={browse}
                      disabled={player.cards.length <= picks.length}>
                      <span aria-hidden>0{i + 1}</span>
                      <Plus aria-hidden />
                      {label}
                    </button>
                  )}
                </div>
                <div className="cc-direction" role="group"
                  aria-label={card ? `${label} · ${t("duel.direction", { asset: ASSETS[card.asset] })}` : label}>
                  {[DIRECTION_LONG, DIRECTION_SHORT].map((direction) => (
                    <button
                      key={direction}
                      disabled={!card || starting}
                      aria-pressed={p?.direction === direction}
                      onClick={() => {
                        sfx.tap();
                        setPicks(picks.map((pick, j) => (i === j ? { ...pick, direction } : pick)));
                      }}
                    >
                      {direction === DIRECTION_LONG
                        ? <><TrendingUp size={15} aria-hidden />LONG</>
                        : <><TrendingDown size={15} aria-hidden />SHORT</>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="cc-hand">
        <header className="cc-lobby-head">
          <h3>{t("duel.yourCollection")} <span>{player.cards.length}</span></h3>
          {picks.length > 0 && (
            <button
              className="cc-text"
              disabled={starting}
              onClick={() => {
                sfx.tap();
                setPicks([]);
              }}
            >
              <RotateCcw size={14} aria-hidden />{es ? "Vaciar mazo" : "Clear deck"}
            </button>
          )}
        </header>
        <div className="cc-tray" ref={hand}>
          {player.cards.map((card, i) => {
            const order = picks.findIndex((p) => p.card_idx === i);
            return (
              <CardView
                key={i}
                card={card}
                size="sm"
                selected={order >= 0}
                badge={order >= 0 ? `#${order + 1}` : undefined}
                disabled={starting || (order < 0 && picks.length >= DECK_SIZE)}
                onClick={() => toggle(i)}
              />
            );
          })}
        </div>
        {player.cards.length < DECK_SIZE && (
          <p className="cc-note">{es ? "Abre un sobre en Colección para completar el mazo." : "Open a pack in Collection to complete your deck."}</p>
        )}
      </div>

      <div className="cc-stake">
        <div className="cc-opponent">
          <Bot size={19} aria-hidden /> VS NEXUS · VRF
          <Timer size={16} aria-hidden /> {DUEL_DURATION_S} s
        </div>
        <div className="cc-lobby-head">
          <label htmlFor="stake">{es ? "Apuesta" : "Stake"}</label>
          <span>{t("stat.table")}: {fmtUsdc(table)} cUSDC</span>
        </div>
        <div className="cc-amount">
          <Coins size={20} aria-hidden />
          <input
            id="stake"
            inputMode="decimal"
            autoComplete="off"
            value={stakeText}
            disabled={starting}
            aria-invalid={!!stakeError}
            aria-describedby="stake-info"
            onChange={(e) => setStakeText(e.target.value.replace(/[^\d.,]/g, ""))}
          />
          cUSDC
        </div>
        <div className="cc-presets">
          {([1, 5, 10, "max"] as const).map((v) => {
            const amount = v === "max" ? maxStake : BigInt(v) * CUSDC;
            return (
              <button
                key={v}
                disabled={starting || amount > maxStake || amount < MIN_STAKE}
                title={`${fmtUsdc(amount)} cUSDC`}
                data-active={v !== "max" && amount === stake}
                onClick={() => {
                  sfx.tap();
                  setStakeText(fmtUsdc(amount));
                }}
              >
                {v === "max" ? t("duel.max") : v}
              </button>
            );
          })}
        </div>
        <div className="cc-prize">
          <Trophy size={17} aria-hidden />{es ? "Ganancia neta" : "Net win"}
          <strong>{stakeError ? "—" : `+${fmtUsdc(stake)}`} cUSDC</strong>
        </div>
        <p id="stake-info" className="cc-note" role="status">
          {stakeError ? <span className="cc-lobby-warn">{stakeError}</span> : (
            <>
              {es ? "Pago bruto si ganas" : "Gross win payout"}: {fmtUsdc(stake * 2n)} cUSDC · {es ? "Pérdida" : "Loss"}: −{fmtUsdc(stake)} cUSDC
              <br/>
              {es ? "Empate: reembolso · Reserva: " : "Tie: refund · Vault: "}
              {vaultFree !== null ? fmtUsdc(vaultFree) : "…"} cUSDC
            </>
          )}
        </p>
        <button
          className="cc-action cc-battle"
          disabled={!ready || !!busy}
          onClick={() => {
            sfx.tap();
            onStart(picks, stake);
          }}
        >
          {starting ? <><LoaderCircle className="cc-spin" aria-hidden />{t("duel.busy")}</>
            : <><Swords aria-hidden />{es ? "A la batalla" : "Start battle"}</>}
        </button>
      </div>
    </section>
  );
}
