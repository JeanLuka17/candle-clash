import { useState } from "react";
import { ArrowDownWideNarrow, Check, ChevronDown, Coins, Layers, Search, SlidersHorizontal } from "lucide-react";
import { ASSETS, DECK_SIZE, MAX_CARDS, NO_DUEL, PACK_SIZE, SELL_PRICE_BY_RARITY, fmtUsdc, powerBps } from "../lib/config";
import { sfx } from "../lib/fx";
import { numLocale, rarityName, t } from "../lib/i18n";
import type { Card, Player } from "../lib/game";
import { CardInspector } from "./CardInspector";
import { CardView, local } from "./CardView";
import { PackShop } from "./PackShop";
import { Compare } from "./MarketIntel";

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

type Selection = { index: number; card: Card; total: number; confirm: boolean };

export function Collection({ player, table, busy, now, onOpenPack, onCancelPack, onSellCard }: Props) {
  const [selling, setSelling] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [rank, setRank] = useState(-1);
  const [sort, setSort] = useState("order");
  const { cards, card_count: total } = player;
  const full = total + PACK_SIZE > MAX_CARDS;
  const sellBlocked = player.active_slot !== NO_DUEL
    ? t("col.sellDuel")
    : total <= DECK_SIZE ? t("col.sellMin", { n: DECK_SIZE }) : null;

  // sell_card takes the original on-chain index, never the position in the filtered view.
  const visible = cards.map((card, index) => ({ card, index })).filter(({ card }) => rank < 0 || card.rarity === rank);
  if (sort === "power") visible.sort((a, b) => powerBps(b.card) - powerBps(a.card));
  if (sort === "rarity") visible.sort((a, b) => b.card.rarity - a.card.rarity);
  if (sort === "asset") visible.sort((a, b) => ASSETS[a.card.asset].localeCompare(ASSETS[b.card.asset], numLocale()));
  const position = visible.findIndex(({ index }) => index === selection?.index);
  const active = visible[position];
  // Polling replaces the player object. Invalidate a selection if a sale shifted the indices.
  const unchanged = selection && selection.total === total && active &&
    active.card.asset === selection.card.asset && active.card.rarity === selection.card.rarity;
  const inspect = (index: number, confirm = false) => {
    if (!cards[index]) return;
    sfx.tap();
    setSelection({ index, card: cards[index], total, confirm });
  };
  const resetGallery = () => {
    setSelection(null);
    setSelling(false);
    setRank(-1);
    setSort("order");
  };
  const prices = SELL_PRICE_BY_RARITY.map((value, r) => `${rarityName(r)} ${fmtUsdc(value)}`).join(" · ");

  return (
    <section className="cc-vault">
      <div className="cc-heading">
        <div className="cc-title">
          <Layers size={23} aria-hidden />
          <h2>{t("col.title")}</h2>
          <span className="cc-capacity" aria-label={local("Cards", "Cartas")}>
            <b>{total.toLocaleString(numLocale())}</b> / {MAX_CARDS.toLocaleString(numLocale())}
          </span>
        </div>
        <div className="cc-tools">
          <label className="cc-filter">
            <SlidersHorizontal size={15} aria-hidden />
            <select aria-label={local("Filter by rarity", "Filtrar por rareza")} value={rank} onChange={(e) => setRank(Number(e.target.value))}>
              <option value={-1}>{local("All rarities", "Todas")}</option>
              {SELL_PRICE_BY_RARITY.map((_, r) => (
                <option value={r} key={r}>
                  {rarityName(r)} ({cards.filter((c) => c.rarity === r).length.toLocaleString(numLocale())})
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden />
          </label>
          <label className="cc-filter">
            <ArrowDownWideNarrow size={17} aria-hidden />
            <select aria-label={local("Sort by", "Ordenar por")} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="order">{local("Default", "Original")}</option>
              <option value="power">{t("card.power")} ↓</option>
              <option value="rarity">{local("Rarity", "Rareza")} ↓</option>
              <option value="asset">{local("Asset", "Activo")}</option>
            </select>
            <ChevronDown size={14} aria-hidden />
          </label>
          <button
            type="button"
            className={`cc-button${full || selling ? " cc-emphasis" : ""}`}
            aria-pressed={selling}
            disabled={!!busy && !selling}
            onClick={() => {
              sfx.tap();
              setSelling(!selling);
            }}
          >
            {selling ? <Check size={16} aria-hidden /> : <Coins size={16} aria-hidden />}
            {selling ? t("col.sellDone") : (
              <>
                <span className="cc-sale-long">{t("col.sellMode")}</span>
                <span className="cc-sale-short">{t("col.sellYes")}</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className="cc-layout">
        <PackShop
          player={player}
          table={table}
          busy={busy}
          now={now}
          onOpenPack={onOpenPack}
          onCancelPack={onCancelPack}
          onReady={resetGallery}
          onInspect={inspect}
        />
        <div className="cc-inventory">
          {!selling && <Compare cards={cards}/>}
          {selling && <p className="cc-sales" role="status">{sellBlocked ?? t("col.sellHint", { prices })}</p>}
          {visible.length ? (
            <>
              <div className={`cc-grid${total <= DECK_SIZE ? " cc-starters" : ""}`}>
                {visible.map(({ card, index }) => (
                  <CardView
                    key={index}
                    card={card}
                    badge={selling && !sellBlocked ? t("col.sellBadge", { amount: fmtUsdc(SELL_PRICE_BY_RARITY[card.rarity]) }) : undefined}
                    disabled={selling && (!!busy || !!sellBlocked)}
                    onClick={() => inspect(index, selling)}
                  />
                ))}
              </div>
              {!selling && (
                <p className="cc-tip">
                  <Search size={15} aria-hidden />
                  {local("Select a card to compare power and resale prices.", "Elige una carta para comparar poder y precios de venta.")}
                </p>
              )}
            </>
          ) : (
            <div className="cc-empty" role="status">
              <Layers size={30} aria-hidden />
              {rank < 0 ? local("Open a pack to start your collection.", "Abre un sobre para empezar tu colección.") : (
                <>
                  {local("No cards of this rarity yet.", "Aún no tienes cartas de esta rareza.")}
                  <button className="cc-button" type="button" onClick={() => setRank(-1)}>{local("Show all", "Ver todas")}</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {unchanged && (
        <CardInspector
          card={active.card}
          position={position}
          count={visible.length}
          confirmSale={selection.confirm}
          busy={busy}
          sellBlocked={sellBlocked}
          onClose={() => setSelection(null)}
          onStep={(delta) => inspect(visible[(position + delta + visible.length) % visible.length].index)}
          onSell={() => onSellCard(active.index)}
        />
      )}
    </section>
  );
}
