import type { PointerEvent, SyntheticEvent } from "react";
import { Zap } from "lucide-react";
import { ASSETS, fmtPower } from "../lib/config";
import { reducedMotion } from "../lib/fx";
import { numLocale, rarityName, t } from "../lib/i18n";
import type { Card } from "../lib/game";
import { GuardianSkin } from "./GuardianSkin";
import "../styles/cards.css";
import "../styles/guardian-skins.css";

export const guardians = ["Helion", "Aurum", "Etherion", "Blitz", "Virox"] as const;
export const local = (en: string, es: string) => (numLocale() === "es" ? es : en);
export const skinNames = () => [
  local("Classic","Clásico"), local("Steel","Acero"), local("Storm","Tormenta"), local("Gold","Oro"), local("Inferno","Infernal"),
];

type Props = {
  card: Card;
  skinRank?: number;
  selected?: boolean;
  disabled?: boolean;
  faceDown?: boolean;
  badge?: string;
  onClick?: () => void;
  size?: "md" | "sm";
};

/** Three candlesticks cut into the seal on the wrapper and card backs. */
export function CardSeal() {
  return (
    <svg className="cc-seal" viewBox="0 0 100 112" fill="currentColor" aria-hidden>
      <path d="M50 1 97 28v21L88 40v-7L50 11 12 33v7l-9 9V28zM3 56l9-9v32l29 17 9 14L3 84zm94 0-9-9v32L59 96l-9 14 47-26z" />
      <path d="M43 35l7-9 7 9v43l-7 10-7-10zM22 47l13-8v40L22 70zm43-8 13 8v23L65 79z" />
      <path d="M50 18v78M28 38v41m44-45v45" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function AssetMark({ asset }: { asset: number }) {
  return (
    <svg className="cc-token" viewBox="0 0 32 32" fill="currentColor">
      {asset === 0 && <path d="M6 4h24l-5 6H1zm-5 9h24l5 6H6zm5 9h24l-5 6H1z" />}
      {asset === 1 && (
        <path transform="rotate(14 16 16)" fillRule="evenodd"
          d="M10 1h3v4h3V1h3v4q12 2 5 10 8 9-5 12v4h-3v-4h-3v4h-3v-4H5l1-4h2V9H5V5h5zm3 8v5q9 0 7-3-1-2-7-2zm0 8v6q10 0 8-4-1-2-8-2z" />
      )}
      {asset === 2 && <path d="M16 0 6 17l10 6 10-6zm0 32L6 19l10 6 10-6z" />}
      {asset === 3 && <path fillRule="evenodd" d="M2 3 12 9h8L30 3l-2 13 2 4-14 11L2 20l2-4zm4 12 7 2v3l-5-2zm20 0-7 2v3l5-2zm-13 7 3 4 3-4z" />}
      {asset === 4 && <path fillRule="evenodd" d="M1 13a8 8 0 0 1 15-5 8 8 0 0 1 15 5v7l-7 7H8l-7-7zm4 0h8a4 4 0 1 0-8 0zm14 0h8a4 4 0 1 0-8 0zM6 18l5 5h10l5-5-10 2z" />}
    </svg>
  );
}

// Measure the stationary button, rotate only its contents. No React render per pointer event.
function tilt({ currentTarget: el, pointerType, clientX, clientY }: PointerEvent<HTMLButtonElement>) {
  if (pointerType === "touch" || reducedMotion()) return;
  const { left, top, width, height } = el.getBoundingClientRect();
  const x = (clientX - left) / width;
  const y = (clientY - top) / height;
  el.style.setProperty("--cc-x", `${x * 100}%`);
  el.style.setProperty("--cc-y", `${y * 100}%`);
  el.style.setProperty("--cc-tilt", `rotateX(${7 - y * 14}deg) rotateY(${x * 18 - 9}deg)`);
}

function resetTilt({ currentTarget: el }: SyntheticEvent<HTMLButtonElement>) {
  for (const name of ["--cc-x", "--cc-y", "--cc-tilt"]) el.style.removeProperty(name);
}

export function CardView({ card, skinRank = card.rarity, selected, disabled, faceDown, badge, onClick, size = "md" }: Props) {
  const asset = ASSETS[card.asset] ?? "?";
  const name = guardians[card.asset];
  const rank = Number.isInteger(skinRank) && skinRank >= 0 && skinRank <= 4 ? skinRank : card.rarity;
  const appearance = rank === card.rarity ? "" : ` · ${local("Skin", "Apariencia")}: ${skinNames()[rank]}`;
  const rarity = rarityName(card.rarity);
  const power = fmtPower(card);
  const label = faceDown
    ? local("Face-down card", "Carta boca abajo")
    : `${asset} · ${name} · ${rarity} · ${t("card.power")} ${power}${appearance}`;
  const interactive = !!onClick && !disabled;
  const classes = [
    "card", "cc-card", `card--${size}`,
    selected && "is-selected",
    disabled && "is-disabled",
    faceDown && "is-face-down",
    interactive && "is-clickable",
  ].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className={classes}
      data-cc-rank={card.rarity}
      data-cc-asset={asset}
      aria-label={badge ? `${label} · ${badge}` : label}
      aria-pressed={selected}
      disabled={!interactive}
      onClick={onClick}
      onPointerMove={interactive ? tilt : undefined}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      onBlur={resetTilt}
    >
      <span className="cc-tilt" aria-hidden>
        <span className="cc-flip">
          <span className="cc-back">
            <CardSeal />
          </span>
          <span className="cc-face">
            <span className="cc-art" data-rank={rank} style={{ backgroundImage: `url(/art/${asset.toLowerCase()}.webp)` }}>
              {rank > 0 && <GuardianSkin asset={card.asset} rank={rank} />}
            </span>
            <span className="cc-foil" />
            <svg className="cc-circuit" viewBox="0 0 200 280" fill="none" stroke="currentColor">
              <path d="M5 104V18L18 5h64l6 5h24l6-5h64l13 13v86M5 170v92l13 13h64l6-5h24l6 5h64l13-13v-92" />
              <path strokeWidth="3" d="M5 59V18L18 5h28m108 0h28l13 13v41M5 229v33l13 13h28m108 0h28l13-13v-33" />
              <path fill="currentColor" stroke="none" d="M2 105l6 7v46l-6 7zm196 0-6 7v46l6 7zM88 3h24l-4 4H92zM88 277h24l-4-4H92z" />
            </svg>
            <span className="cc-symbol" translate="no"><AssetMark asset={card.asset} />{asset}</span>
            <span className="cc-stripes">
              {[0, 1, 2, 3].map((i) => <i key={i} data-lit={i <= card.rarity} />)}
            </span>
            <span className="cc-name" translate="no">{name}</span>
            <span className="cc-foot">
              <span className="cc-rarity">{rarity}</span>
              <span className="cc-power"><Zap fill="currentColor" />{power}</span>
            </span>
            {badge && <span className="cc-badge">{badge}</span>}
          </span>
        </span>
      </span>
    </button>
  );
}
