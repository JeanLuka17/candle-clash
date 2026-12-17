import { useEffect, useRef, useState } from "react";
import { Clock3, PackageOpen, RotateCcw } from "lucide-react";
import { MAX_CARDS, PACK_PRICE, PACK_SIZE, VRF_TIMEOUT_S, fmtUsdc } from "../lib/config";
import { sfx } from "../lib/fx";
import type { Card, Player } from "../lib/game";
import { numLocale, rarityName, t } from "../lib/i18n";
import { CardDialog } from "./CardDialog";
import { local } from "./CardView";
import { PackFoil, PackReveal } from "./PackReveal";

type Props = {
  player: Player;
  table: bigint;
  busy: string | null;
  now: number;
  onOpenPack: () => Promise<Card[] | null>;
  onCancelPack: () => void;
  onInspect: (index: number) => void;
  onReady: () => void;
};

// Individual drop rates; mirrors RARITY_CUMULATIVE_PCT in state.rs.
const rates = [70, 22, 7, 1];

export function PackShop({ player, table, busy, now, onOpenPack, onCancelPack, onInspect, onReady }: Props) {
  const [waiting, setWaiting] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [failedAt, setFailedAt] = useState<number | null>(null);
  const [reveal, setReveal] = useState<{ cards: Card[]; start: number } | null>(null);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const { pending_pack: pending, pack_requested_at, card_count } = player;
  const remaining = Math.max(0, pack_requested_at + VRF_TIMEOUT_S - now);
  const opening = pending || waiting || busy === "pack" || busy === "cancel-pack";
  const needed = card_count + PACK_SIZE - MAX_CARDS;
  const poor = table < PACK_PRICE;
  const price = fmtUsdc(PACK_PRICE);

  const open = async () => {
    const id = ++request.current;
    sfx.tap();
    setFailedAt(null);
    setMinimized(false);
    setWaiting(true);
    const cards = await onOpenPack().catch(() => null);
    if (id !== request.current) return;
    setWaiting(false);
    if (!cards?.length) {
      setFailedAt(card_count);
      return;
    }
    sfx.pack();
    onReady();
    setReveal({ cards, start: card_count });
  };

  const refund = () => {
    // A late completion of the original wait must not reopen the dialog.
    request.current++;
    setWaiting(false);
    setFailedAt(null);
    onCancelPack();
  };

  const action = opening ? (
    <div className="cc-pending">
      {pending && remaining === 0 ? (
        <button type="button" className="cc-button cc-gold" onClick={refund} disabled={!!busy && busy !== "pack"} data-tour="pack">
          <RotateCcw size={17} aria-hidden />
          {busy === "cancel-pack" ? local("Refunding…", "Reembolsando…") : t("col.refund", { price })}
        </button>
      ) : (
        <span className="cc-countdown" data-tour="pack">
          <Clock3 size={16} aria-hidden />
          {pending
            ? `${local("Refund in", "Reembolso en")} ${remaining.toLocaleString(numLocale())} s`
            : t("col.opening")}
        </span>
      )}
    </div>
  ) : (
    <>
      <button type="button" className="cc-button cc-gold" data-tour="pack" onClick={open} disabled={!!busy || needed > 0 || poor}>
        <PackageOpen size={18} aria-hidden />{t("col.open", { price })}
      </button>
      {needed > 0 ? (
        <small className="cc-warning">
          {local("Free slots needed", "Espacios por liberar")}: {needed.toLocaleString(numLocale())}
        </small>
      ) : poor ? <small className="cc-warning">{t("col.poor")}</small> : null}
      {failedAt === card_count && (
        <small role="alert" className="cc-warning">
          {local("Pack not confirmed. Check your collection.", "Sobre sin confirmar. Revisa tu colección.")}
        </small>
      )}
    </>
  );
  const modal = waiting && !minimized;

  return (
    <aside className="cc-shop">
      <div className="cc-product" aria-hidden>
        <span /><span />
        <PackFoil />
      </div>
      <div className="cc-offer">
        <div className="cc-eyebrow">{PACK_SIZE.toLocaleString(numLocale())} {local("cards", "cartas")} · MagicBlock VRF</div>
        <h3>{local("Guardian pack", "Sobre de guardianes")}</h3>
        {!modal && action}
        {opening && !modal && <small role="status">{t("fx.packWaiting")}</small>}
      </div>
      <div className="cc-odds">
        {rates.map((rate, r) => (
          <span key={r} data-cc-rank={r}>
            <i className="cc-gem" />{rarityName(r)}
            <b>{(rate / 100).toLocaleString(numLocale(), { style: "percent" })}</b>
          </span>
        ))}
      </div>
      {modal && (
        <CardDialog title={t("col.opening")} onClose={() => setMinimized(true)}>
          <div className="cc-wait">
            <PackFoil />
            <h2>{t("col.opening")}</h2>
            <p role="status">{t("fx.packWaiting")}</p>
            {action}
            <button className="cc-turn" type="button" onClick={() => setMinimized(true)}>
              {local("Wait in background", "Esperar en segundo plano")}
            </button>
          </div>
        </CardDialog>
      )}
      {reveal && (
        <PackReveal
          cards={reveal.cards}
          onClose={() => setReveal(null)}
          onInspect={(i) => {
            setReveal(null);
            const idx = reveal.start + i;
            const current = player.cards[idx];
            if (current?.asset === reveal.cards[i].asset && current.rarity === reveal.cards[i].rarity) onInspect(idx);
          }}
        />
      )}
    </aside>
  );
}
