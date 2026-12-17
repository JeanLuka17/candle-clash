import { useEffect, useRef } from "react";
import { Crown } from "lucide-react";
import { DIRECTION_LONG, DUEL_RUNNING } from "../lib/config";
import { reducedMotion, sfx } from "../lib/fx";
import type { Duel } from "../lib/game";
import { t } from "../lib/i18n";
import { fmtMove, fmtPrice, fmtPts, toNumber, type CardLine } from "../lib/prices";
import type { BattleReplay } from "./LiveDuel";
import { CardView } from "./CardView";
import { Sparkline } from "./Sparkline";

type Props = {
  duel: Duel;
  lines?: CardLine[];
  history: BattleReplay["history"];
  mvp: CardLine | null;
  now: number;
  rival?: boolean;
  hidden?: boolean;
};

/** Only the strongest hit per side, at least half a point. Ignore seeks and reloads. */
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
    if (peak < 50) return;
    const i = changes.findIndex((v) => Math.abs(v) === peak);
    lastHit.current = performance.now();
    if (!rival && peak >= 100) sfx.impact(lines[i].card.asset);
    if (reducedMotion()) return;
    const target = deck.current?.children[i];
    const burst = target?.querySelector(".battle-impact");
    if (!target?.animate || !burst) return;
    const gain = changes[i] > 0;
    const color = gain ? "var(--long)" : "var(--short)";
    target.animate([
      { transform: "translateY(0)" },
      { transform: `translateY(${gain ? -6 : 4}px)`, filter: `drop-shadow(0 0 10px ${color})` },
      { transform: "translateY(0)" },
    ], { duration: 400, easing: "ease-out" });
    burst.animate([
      { transform: "scale(.2)", opacity: 0.95, color },
      { transform: "scale(1.6)", opacity: 0, color },
    ], { duration: 530, easing: "ease-out" });
  }, [lines, now, rival]);
  return deck;
}

export function BattleDeck({ duel, history, lines, mvp, now, rival, hidden }: Props) {
  const cards = rival ? duel.cards_b : duel.cards_a;
  const picks = rival ? duel.deck_b : duel.deck_a;
  const end = duel.start_ts + duel.duration_s;
  const deck = useImpact(duel.status === DUEL_RUNNING && now < end ? lines : undefined, now, !!rival);
  return (
    <div
      ref={deck}
      role="group"
      aria-label={rival ? "NEXUS" : t("live.you")}
      className={`battle-deck ${rival ? "battle-rival" : ""}`}
    >
      {cards.map((card, i) => {
        const line = lines?.[i];
        const long = picks[i].direction === DIRECTION_LONG;
        const dmg = line?.damage ?? 0n;
        const best = line === mvp;
        return (
          <div key={i} className={`battle-slot ${best ? "is-mvp" : ""}`}>
            <div className="battle-art" aria-hidden={hidden}>
              <CardView card={card} size="sm" faceDown={hidden} />
              <i className="battle-impact" aria-hidden />
              {best && <b className="battle-mvp"><Crown size={13} aria-hidden /> MVP</b>}
            </div>
            {hidden ? <div className="battle-sealed" aria-hidden>?</div> : (
              <div className="battle-stats">
                <div className="battle-hit">
                  <span className={long ? "pos" : "neg"}>{long ? "▲ LONG" : "▼ SHORT"}</span>
                  <strong className={dmg > 0n ? "pos" : dmg < 0n ? "neg" : ""}>{line ? fmtPts(dmg) : "—"}</strong>
                </div>
                <Sparkline
                  points={line ? history[card.asset] ?? [] : []}
                  t0={duel.start_ts}
                  t1={end}
                  base={toNumber(duel.start_price[card.asset], card.asset)}
                  tone={dmg > 0n ? "up" : dmg < 0n ? "down" : "flat"}
                />
                <div className="battle-market">
                  <span>{line ? fmtPrice(line.end, card.asset) : "—"}</span>
                  <span className={line && line.move > 0n ? "pos" : line && line.move < 0n ? "neg" : ""}>
                    {line ? fmtMove(line.move) : "—"}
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
