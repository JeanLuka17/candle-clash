import { useState } from "react";
import { ChevronLeft, ChevronRight, Coins, Rotate3D, Zap } from "lucide-react";
import { ASSETS, ASSET_NAMES, SELL_PRICE_BY_RARITY, fmtPower, fmtUsdc } from "../lib/config";
import { sfx } from "../lib/fx";
import type { Card } from "../lib/game";
import { numLocale, rarityName, t } from "../lib/i18n";
import { CardDialog } from "./CardDialog";
import { CardView, guardians, local } from "./CardView";

type Props = {
  card: Card;
  position: number;
  count: number;
  confirmSale: boolean;
  busy: string | null;
  sellBlocked: string | null;
  onClose: () => void;
  onStep: (direction: number) => void;
  onSell: () => Promise<unknown>;
};

export function CardInspector({ card, position, count, confirmSale, busy, sellBlocked, onClose, onStep, onSell }: Props) {
  const [back, setBack] = useState(false);
  const [confirm, setConfirm] = useState(confirmSale);
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { asset, rarity } = card;
  const price = fmtUsdc(SELL_PRICE_BY_RARITY[rarity]);
  const name = guardians[asset];
  const step = (delta: number) => {
    setBack(false);
    onStep(delta);
  };
  const flip = () => {
    sfx.tap();
    setBack(!back);
  };
  const sell = async () => {
    if (busy || sellBlocked || submitting) return;
    setFailed(false);
    setSubmitting(true);
    // App.run returns null on failure and resolves with undefined on success.
    const result = await onSell().catch(() => null);
    if (result !== null) return onClose();
    setSubmitting(false);
    setFailed(true);
  };
  const canStep = !confirm && count > 1;
  const flipLabel = back ? local("Show front", "Ver frente") : local("Show back", "Ver reverso");

  return (
    <CardDialog title={name} onClose={onClose} onStep={canStep ? step : undefined}>
      <div className="cc-inspect" data-cc-rank={rarity}>
        <div className="cc-preview">
          <CardView card={card} faceDown={back} onClick={flip} />
          <button className="cc-turn" type="button" onClick={flip}>
            <Rotate3D size={16} aria-hidden />{flipLabel}
          </button>
        </div>
        <div className="cc-details">
          <div className="cc-eyebrow" translate="no">{ASSET_NAMES[asset]} / {ASSETS[asset]}</div>
          <h2 translate="no" aria-live="polite">{name}</h2>
          {confirm ? (
            <>
              <p>{t("col.sellConfirm", { card: `${ASSETS[asset]} ${rarityName(rarity)} ${fmtPower(card)}`, amount: price })}</p>
              {failed && <p className="cc-warning" role="alert">{local("Sale not confirmed. Check your collection.", "Venta sin confirmar. Revisa tu colección.")}</p>}
              {sellBlocked && <p>{sellBlocked}</p>}
              <div className="cc-actions">
                <button className="cc-button" type="button" onClick={onClose}>{t("col.sellNo")}</button>
                <button type="button" className="cc-button cc-gold" disabled={!!busy || submitting || !!sellBlocked} onClick={sell}>
                  {submitting ? t("col.selling") : t("col.sellYes")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p>{local("Power multiplies the price move in a duel.", "El poder multiplica el cambio de precio en un duelo.")}</p>
              <table className="cc-levels">
                <thead>
                  <tr>
                    <th>{local("Rarity", "Rareza")}</th>
                    <th><Zap size={12} aria-hidden /> {t("card.power")}</th>
                    <th>{local("Sale", "Venta")} (cUSDC)</th>
                  </tr>
                </thead>
                <tbody>
                  {SELL_PRICE_BY_RARITY.map((value, r) => (
                    <tr key={r} data-cc-rank={r} aria-current={r === rarity}>
                      <th><i className="cc-gem" />{rarityName(r)}</th>
                      <td>{fmtPower({ asset, rarity: r })}</td>
                      <td>{fmtUsdc(value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="cc-actions">
                {canStep && (
                  <div className="cc-pages">
                    <button className="cc-icon" type="button" aria-label={local("Previous card", "Carta anterior")} onClick={() => step(-1)}>
                      <ChevronLeft aria-hidden size={18} />
                    </button>
                    {(position + 1).toLocaleString(numLocale())}/{count.toLocaleString(numLocale())}
                    <button className="cc-icon" type="button" aria-label={local("Next card", "Carta siguiente")} onClick={() => step(1)}>
                      <ChevronRight aria-hidden size={18} />
                    </button>
                  </div>
                )}
                <button
                  className="cc-button"
                  type="button"
                  disabled={!!busy || !!sellBlocked}
                  onClick={() => {
                    setBack(false);
                    setConfirm(true);
                    sfx.tap();
                  }}
                >
                  <Coins size={16} aria-hidden />{t("col.sellYes")} · {price} cUSDC
                </button>
              </div>
              {sellBlocked && <small>{sellBlocked}</small>}
            </>
          )}
        </div>
      </div>
    </CardDialog>
  );
}
