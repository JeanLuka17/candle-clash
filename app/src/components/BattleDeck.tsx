import { useEffect, useRef } from "react";
import { Crown, Zap } from "lucide-react";
import { DIRECTION_LONG } from "../lib/config";
import type { Move } from "../lib/arcade";
import type { Shot } from "../lib/moves";
import { reducedMotion, sfx } from "../lib/fx";
import type { Duel } from "../lib/game";
import { fmtMove, fmtPrice, fmtPts, toNumber, type CardLine } from "../lib/prices";
import type { BattleReplay } from "./LiveDuel";
import { CardView, guardians, local as l } from "./CardView";
import { Sparkline } from "./Sparkline";
import { launchAttack } from "./ArenaEffects";

type Props = {
  name: string;
  duel: Duel;
  lines?: CardLine[];
  history: BattleReplay["history"];
  mvp: CardLine[];
  active: boolean;
  star: number;
  shot?: Shot;
  action?: Move;
  now: number;
  rival?: boolean;
  hidden?: boolean;
  selected?: number;
  select?: (i:number) => void;
  skins?: number[];
};

/** Only the strongest hit per side. Ignore seeks and reloads. */
function useImpact(lines: CardLine[] | undefined, now: number, rival: boolean) {
  const deck = useRef<HTMLDivElement>(null);
  const previous = useRef<{ lines: CardLine[]; now: number }>();
  const lastHit = useRef(-Infinity);
  useEffect(() => {
    const prev = previous.current;
    previous.current = lines && { lines, now };
    if (!prev || !lines || now < prev.now || now - prev.now > 3) return;
    if (performance.now() - lastHit.current < 700) return;
    const changes = lines.map((line, i) => Number(line.damage - prev.lines[i].damage));
    const peak = Math.max(...changes.map(Math.abs));
    if (peak < 10) return;
    const i = changes.findIndex((v) => Math.abs(v) === peak);
    lastHit.current = performance.now();
    if (!rival && peak >= 100) sfx.impact(lines[i].card.asset);
    if (reducedMotion()) return;
    const target = deck.current?.children[i];
    const burst = target?.querySelector(".battle-impact");
    if (!target?.animate || !burst) return;
    const gain = changes[i] > 0;
    if (gain && peak >= 100) launchAttack(target, lines[i].card.asset, rival, i);
    const color = gain ? "var(--long)" : "var(--short)";
    const points = target.querySelector<HTMLElement>(".battle-delta");
    if (points) {
      points.textContent = fmtPts(BigInt(changes[i]));
      points.style.color = color;
      points.animate([
        { transform: "translate(-50%, 30%) scale(.7)", opacity: 0 },
        { transform: "translate(-50%, -10%)", opacity: 1, offset: .25 },
        { transform: "translate(-50%, -100%)", opacity: 0 },
      ], { duration: peak >= 100 ? 650 : 400, easing: "ease-out" });
    }
    target.animate([
      { transform: "translateY(0)" },
      { transform: `translateY(${gain ? -6 : 4}px)`, filter: `drop-shadow(0 0 10px ${color})` },
      { transform: "translateY(0)" },
    ], { duration: peak >= 100 ? 540 : 300, easing: "ease-out" });
    burst.animate([
      { transform: "scale(.2)", opacity: 0.95, color },
      { transform: "scale(1.6)", opacity: 0, color },
    ], { duration: 530, easing: "ease-out" });
  }, [lines, now, rival]);
  return deck;
}

export function BattleDeck({ name, duel, history, lines, mvp, now, rival, hidden, active, shot, star, action, selected, select, skins }: Props) {
  const cards = rival ? duel.cards_b : duel.cards_a;
  const picks = rival ? duel.deck_b : duel.deck_a;
  const end = duel.start_ts + duel.duration_s;
  const deck = useImpact(active && !shot ? lines : undefined, now, !!rival);
  return (
    <div
      ref={deck}
      role="group"
      aria-label={name}
      data-selectable={!!select}
      className={`battle-deck ${rival ? "battle-rival" : ""}`}
    >
      {cards.map((card, i) => {
        const line = lines?.[i];
        const long = picks[i].direction === DIRECTION_LONG;
        const dmg = line?.damage ?? 0n;
        const score = line ? fmtPts(dmg) : "—";
        const price = line ? fmtPrice(line.end, card.asset) : "—";
        const move = line ? fmtMove(line.move) : "—";
        const best = line && mvp.includes(line);
        const streak = active && star === i;
        const surge = shot?.rival === !!rival && shot.cards.some(c => c.pick === line?.pick);
        return (
          <div key={i} data-surge={surge} data-chosen={!!select && selected===i}
            title={!hidden && line ? `${name} · ${guardians[card.asset]} · ${price} (${move})` : undefined}
            className={`battle-slot ${best ? "is-mvp" : streak ? "is-streak" : ""}`}>
            <div className="battle-art" aria-hidden={hidden}>
              <CardView card={card} size="sm" faceDown={hidden} selected={select && selected===i} onClick={select && (() => select(i))}
                skinRank={skins?.[i]}/>
              <i className="battle-impact" aria-hidden />
              <span className="battle-delta" aria-hidden/>
              {action?.index === i && <span key={action.frame} className={`battle-boost boost-${action.kind}`} aria-hidden/>}
              {streak && <b className="battle-streak"><Zap size={11} fill="currentColor"/>{l("On fire","En racha")}</b>}
              {best && <b className="battle-mvp"><Crown size={13} aria-hidden /> MVP</b>}
            </div>
            {hidden ? <div className="battle-sealed" aria-hidden>?</div> : (
              <div className="battle-stats" onClick={select && (() => select(i))}>
                {select && <b className="bench-name">{guardians[card.asset]}</b>}
                <div className="battle-hit">
                  <span className={long ? "pos" : "neg"}>{long ? "▲ LONG" : "▼ SHORT"}</span>
                  <strong data-wide={score.length > 6} className={dmg > 0n ? "pos" : dmg < 0n ? "neg" : ""}>{score}</strong>
                </div>
                <Sparkline
                  points={line ? history[card.asset] ?? [] : []}
                  t0={duel.start_ts}
                  t1={end}
                  base={toNumber(duel.start_price[card.asset], card.asset)}
                  tone={dmg > 0n ? "up" : dmg < 0n ? "down" : "flat"}
                />
                <div className="battle-market">
                  <span>{price}</span>
                  <span className={line && line.move > 0n ? "pos" : line && line.move < 0n ? "neg" : ""}>
                    {move}
                  </span>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
