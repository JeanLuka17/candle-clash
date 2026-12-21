import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { BattleView as Props } from "../three/types";
import { useRender, Viewport } from "./Graphics";
import { playContact, reducedMotion, setMusicArena } from "../lib/fx";
import { fmtPts } from "../lib/prices";
import { guardians, local as l } from "./CardView";
import { StageScenery } from "./StageScenery";
import "../styles/fighters.css";

export const fighters = [...guardians, "NEXUS", "Frostfang", "Venom", "Raijin", "Titan", "Nyx", "Kitsu"];
export const arenas = ["Neon District", "Solar Forge", "Crystal Palace", "Toxic Jungle", "Void Dimension", "Nexus Core"];
const tones = ["#bc81ff","#ffbd35","#50dcff","#ff8935","#a4ff52","#ff3861","#8cecff","#b6f544","#ffc93f","#ce8dff","#d473ff","#ff6673"];
export const fighterArt = (id:number) => `/fighters/${id}.svg`;

// Signature opener, follow-ups and idle cadence in roster order.
const styles = [
  ["dive", "kick", "rising", 1.25],   // Helion
  ["rising", "smash", "cross", 1.8],  // Aurum
  ["smash", "dive", "rising", 1.55],  // Etherion
  ["cross", "kick", "cross", .85],    // Blitz
  ["kick", "dive", "kick", .98],      // Virox
  ["cross", "smash", "rising", 1.7],  // NEXUS
  ["dive", "cross", "smash", 1.15],   // Frostfang
  ["smash", "cross", "smash", 1.4],   // Venom
  ["rising", "dive", "cross", 1.08],  // Raijin
  ["smash", "rising", "smash", 2],    // Titan
  ["cross", "rising", "kick", 1.62],  // Nyx
  ["kick", "cross", "dive", .96],     // Kitsu
] as const;
const parts = ["back","lead-leg","lead-arm","rear-leg","torso","head","ready","punch","parry"];

function ScoreChanges({tick, a, b, active}: Pick<Props,"tick"|"a"|"b"|"active">) {
  const prev = useRef({tick, a, b});
  const [delta, setDelta] = useState({tick, values:[0n,0n]});
  useEffect(() => {
    const old = prev.current;
    prev.current = {tick,a,b};
    if (!active || tick <= old.tick || tick - old.tick > 3 || reducedMotion()) return;
    if (a !== old.a || b !== old.b) setDelta({tick, values:[a-old.a,b-old.b]});
  }, [active, tick, a, b]);
  return <>{delta.values.map((value,i) => value !== 0n &&
    <strong key={`${delta.tick}:${i}`} className={`stage-points side-${i} ${value < 0n ? "neg" : "pos"}`}>
      {fmtPts(value)}
    </strong>)}</>;
}

export function FighterStage(props: Props & { notice?: React.ReactNode }) {
  const { arena, ally, enemy, tick, a, b, active, alert, paused, winner, notice } = props;
  const {ready, flat, report} = useRender();
  useEffect(() => {
    setMusicArena(arena);
    return () => setMusicArena(0);
  }, [arena]);
  return <div className="fighter-stage" data-paused={!!paused} data-warning={!!alert}
    data-renderer={ready ? "3d" : "2d"} data-market={props.environment}>
    <Viewport view={props} ready={report}/>
    {!ready && <StageScenery arena={arena} paused={!active || !!paused}/>}
    {/* Both renderers use the same unobstructed space between the floating decks. */}
    <div className="stage-frame">
      {flat && <FlatExchange {...props}/>}
      {!winner && <ScoreChanges tick={tick} a={a} b={b} active={active && !paused}/>}
    </div>
    <div className="stage-banner">
      <b>{fighters[ally]}</b>
      <span>{paused ? l("Paused","En pausa") : alert ? `${l("Attack","Ataque")} · ${alert}s` : arenas[arena]}</span>
      <b>{fighters[enemy]}</b>
    </div>
    {notice}
  </div>;
}

function FlatExchange({ally, enemy, allyRank, enemyRank, active, winner, tick, action, alert, paused}: Props) {
  const [{round,command},setExchange] = useState<{round:number;command?:NonNullable<Props["action"]>["kind"]}>({round:0});
  // Act on the click, rather than waiting for the next price or idle cycle.
  useEffect(() => {
    if (!action || reducedMotion()) return;
    const defend = action.kind === "shield" || action.kind === "guard";
    if (!defend && action.kind !== "counter" && action.kind !== "boost") return;
    setExchange(({round}) => ({
      round:round + ((round % 2 === 1) === defend ? 2 : 1), command:action.kind,
    }));
  }, [action?.frame,action?.kind]);
  const acting = action && action.fighter === ally && tick - action.frame >= 0 && tick - action.frame < 5 ? action.kind : "";
  const block = ["shield","guard","freeze"].includes(acting);
  const frozen = !!paused || (!active && !winner);
  const right = round % 2 === 1;
  const attacker = right ? enemy : ally;
  const technique = command === "counter" ? "cross" : styles[attacker][Math.floor(round/2)%3];
  const blocked = (right && (block || !!command)) || (!command && round % 3 === 1);
  const knockdown = !blocked && (command === "counter" || round % 8 === 3);
  const ranged = !command && (attacker===2 || attacker===4 || attacker===5) && Math.floor(round/2)%3===1;
  return (
    <div className="stage-play" data-frozen={frozen} data-technique={technique} data-block={blocked}
      data-reverse={right} data-finished={!!winner}
      style={{"--strike":tones[attacker]} as CSSProperties}
      data-knockdown={knockdown} data-command={command} data-ranged={ranged} data-attacker={attacker} aria-hidden>
      {[ally,enemy].map((id, i) => {
        const attack = !!i === right;
        const outcome = winner ? winner === i + 1 ? "win" : "lose" : "";
        const rank = id < 5 ? (i ? enemyRank : allyRank) : undefined;
        return <div key={i} className={`stage-body side-${i} ${outcome}`} data-role={winner ? "" : attack ? "attack" : "defend"}
          style={{"--aura":tones[id], "--cadence":`${styles[id][3]}s`} as CSSProperties}>
          <div className="stage-face">
            {/* The attacker's CSS timeline is the clock, including pause/resume.
                 Price updates never restart the rig. */}
            <div className="stage-motion" key={round} onAnimationEnd={e => {
              if (e.target === e.currentTarget && attack && !winner) setExchange({round:round+1});
            }}>
              <div className="stage-shadow"/>
              <div className="stage-breath">
                <svg viewBox="0 0 300 300" className={id < 5 ? "fighter-skin" : undefined} data-rank={rank}>
                  {parts.map(part => <use key={part} className={part} href={`${fighterArt(id)}#${part}`}/>)}
                </svg>
                {!i && acting && <i key={action?.frame} className={`skill-ring ${block ? "barrier" : "surge"}`}/>}
                {!!i && !!alert && <i className="skill-ring incoming"/>}
              </div>
            </div>
          </div>
        </div>;
      })}
      {!winner && <div key={`hit-${round}`} className={`stage-fx ${right ? "reverse" : ""}`}>
        {ranged && <div className="stage-bolt"/>}
        <div className="stage-spark" onAnimationStart={() => {
          if (!frozen) playContact(attacker, blocked ? "block" : knockdown || technique === "smash" || technique === "rising" ? "heavy" : "hit");
        }}>
          {Array.from({length:9},(_,i) => <i key={i} style={{transform:`rotate(${i*40}deg)`}}/>)}
        </div>
      </div>}
    </div>
  );
}
