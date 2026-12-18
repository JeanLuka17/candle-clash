import { useEffect, useState, type CSSProperties } from "react";
import { ChevronsRight, Layers } from "lucide-react";
import { PACK_SIZE } from "../lib/config";
import { reducedMotion, sfx } from "../lib/fx";
import type { Card } from "../lib/game";
import { numLocale, rarityName, t } from "../lib/i18n";
import { CardDialog } from "./CardDialog";
import { CardSeal, CardView, local } from "./CardView";

export function PackFoil() {
  return (
    <div className="cc-wrapper" aria-hidden translate="no">
      <div className="cc-sachet">
        <span className="cc-crimp" />
        <CardSeal />
        <span className="cc-brand">Candle<br /><strong>Clash</strong></span>
        <span className="cc-quantity">{PACK_SIZE.toLocaleString(numLocale())} {local("Cards", "Cartas")}</span>
        <span className="cc-crimp" />
      </div>
    </div>
  );
}

type Props = {
  cards: Card[];
  onClose: () => void;
  onInspect: (index: number) => void;
};

export function PackReveal({ cards, onClose, onInspect }: Props) {
  const [skip, setSkip] = useState(reducedMotion);
  const [shown, setShown] = useState(0);
  const complete = skip || shown === cards.length;

  useEffect(() => {
    if (skip) return;
    const timers = cards.map((card, i) => window.setTimeout(() => {
      setShown(i + 1);
      sfx.reveal(card.rarity);
    }, 1150 + i * 840));
    return () => timers.forEach(window.clearTimeout);
  }, [cards, skip]);

  const skipAhead = () => {
    setSkip(true);
    sfx.reveal(Math.max(...cards.slice(shown).map((c) => c.rarity)));
  };

  return (
    <CardDialog title={t("col.revealTitle")} onClose={onClose}>
      <div className={`cc-cinema${skip ? " cc-skip" : ""}`}>
        <div className="cc-eyebrow">MagicBlock VRF</div>
        <h2>{t("col.revealTitle")}</h2>
        <div className="cc-stage">
          {!skip && <div className="cc-burst"><PackFoil /></div>}
          {cards.map((card, index) => {
            const visible = skip || index < shown;
            return (
              <div
                className="cc-deal"
                key={index}
                data-cc-rank={card.rarity}
                data-shown={visible}
                style={{ "--cc-order": index } as CSSProperties}
              >
                {card.rarity === 3 && visible && !skip && <span className="legend-portal" aria-hidden/>}
                <CardView card={card} faceDown={!visible} onClick={complete ? () => onInspect(index) : undefined} />
                {visible && !skip && (
                  <span className="cc-rays" aria-hidden>
                    {Array.from({ length: card.rarity >= 2 ? 16 : 8 }, (_, k) => (
                      <i key={k} style={{ "--cc-angle": `${k * 137.5}deg` } as CSSProperties} />
                    ))}
                  </span>
                )}
                <span className="cc-caption" aria-live="polite">
                  {visible && <><i className="cc-gem" />{rarityName(card.rarity)}</>}
                </span>
              </div>
            );
          })}
        </div>
        <button type="button" className="cc-button cc-gold" onClick={complete ? onClose : skipAhead}>
          {complete ? <Layers size={18} aria-hidden /> : <ChevronsRight size={18} aria-hidden />}
          {complete ? t("col.toCollection") : t("col.revealAll")}
        </button>
      </div>
    </CardDialog>
  );
}
