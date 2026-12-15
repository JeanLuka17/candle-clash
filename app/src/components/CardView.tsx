import { ASSETS, ASSET_NAMES, RARITIES } from "../lib/config";
import type { Card } from "../lib/game";

type Props = {
  card: Card;
  selected?: boolean;
  disabled?: boolean;
  faceDown?: boolean;
  badge?: string;
  onClick?: () => void;
  size?: "md" | "sm";
};

export function CardView({ card, selected, disabled, faceDown, badge, onClick, size = "md" }: Props) {
  const asset = ASSETS[card.asset] ?? "?";
  const cls = [
    "card",
    `card--${size}`,
    `asset-${asset.toLowerCase()}`,
    `rarity-${card.rarity}`,
    selected && "is-selected",
    disabled && "is-disabled",
    faceDown && "is-face-down",
    onClick && !disabled && "is-clickable",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={cls} onClick={onClick} disabled={disabled || !onClick} tabIndex={onClick ? 0 : -1}>
      <span className="card__inner">
        <span className="card__back" aria-hidden>
          <span className="card__back-mark">CC</span>
        </span>
        <span className="card__front">
          <span className="card__top">
            <span className="card__ticker">{asset}</span>
            <span className="card__rarity" title={RARITIES[card.rarity]}>
              {RARITIES[card.rarity]}
            </span>
          </span>
          <span className="card__emblem" aria-hidden>
            <span className="card__candle">
              <span className="card__wick" />
              <span className="card__body" />
            </span>
          </span>
          <span className="card__name">{ASSET_NAMES[card.asset]}</span>
          <span className="card__power">
            <span className="card__power-label">Poder</span>
            <span className="card__power-value">
              ×{(card.power_bps / 10_000).toLocaleString("es", { minimumFractionDigits: 2 })}
            </span>
          </span>
        </span>
      </span>
      {badge && <span className="card__badge">{badge}</span>}
    </button>
  );
}
