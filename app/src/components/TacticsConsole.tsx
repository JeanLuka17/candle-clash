import { useEffect, useId, useRef, useState } from "react";
import { ArrowDownUp, Check, ChevronDown, ChevronsUp, CircleHelp, Crosshair, Crown, Eclipse, Flame, Hand,
  Link2, LockKeyhole, Rocket, Shield, ShieldCheck, Skull, Snowflake, Sparkles, Swords, TrendingDown,
  TrendingUp, X, Zap } from "lucide-react";
import { type Skill, attackPenalty, describe, effect, impacts, type tactics } from "../lib/tactics";
import type { Move } from "../lib/arcade";
import { ASSETS, DUEL_DURATION_S } from "../lib/config";
import { reducedMotion } from "../lib/fx";
import { getLang } from "../lib/i18n";
import { marketEffect, marketLabel } from "../lib/marketEvents";
import { synergyName } from "../lib/synergies";
import { local as l } from "./CardView";
import { fighters } from "./FighterStage";
import { pairOptions, SynergyList } from "./Synergies";
import "../styles/tactics.css";
import "../styles/battle-orbs.css";

const icons = {
  shield: Shield, boost: Zap, invert: ArrowDownUp, freeze: Snowflake, combo: Swords,
  counter: Crosshair, ultimate: Flame, power: Sparkles, guard: ShieldCheck, risk: ChevronsUp, turn: ArrowDownUp,
  hold: Hand, up: TrendingUp, down: TrendingDown,
};
const ultimateIcons = { SOL: Flame, BTC: Crown, ETH: Eclipse, BONK: Rocket, PEPE: Skull };
export function skillName(kind: Skill) {
  return ({
    shield: l("Shield","Escudo"), boost: l("Boost","Potenciar"), invert: l("Flip","Invertir"),
    freeze: l("Freeze","Congelar"), combo:"Combo", counter:l("Counter","Contraataque"),
    power:l("Power","Poder"), ultimate:l("Ultimate","Definitiva"), turn:l("Free flip","Giro gratis"),
    guard:l("Protect","Proteger"), risk:l("Risk","Arriesgar"),
  })[kind];
}

type OrbProps = {
  kind: keyof typeof icons; label: string; hint: string; cost?: number; reason?: string;
  partner?: number; coin?: typeof ASSETS[number]; recommended?: boolean; used?: boolean;
  cooldown?: { left: number; total: number }; charge?: number; onCast: () => void;
};

// The cast may immediately replace the entire row (More, Counter, halftime).
function flashOrb(button: HTMLButtonElement) {
  if (reducedMotion()) return;
  const dock = button.closest(".tactics, .live-calls");
  const orb = button.querySelector(".orb");
  if (!dock || !orb) return;
  const bounds = dock.getBoundingClientRect();
  const {left,top,width,height} = orb.getBoundingClientRect();
  const burst = document.createElement("span");
  burst.className = "orb-burst";
  burst.setAttribute("aria-hidden","true");
  burst.style.color = getComputedStyle(orb).color;
  burst.style.left = `${left - bounds.left + width/2}px`;
  burst.style.top = `${top - bounds.top + height/2}px`;
  dock.appendChild(burst);
  window.setTimeout(() => burst.remove(), 600);
}

export function BattleOrb({kind, label, hint, cost, reason, cooldown, charge, partner, coin, used, recommended, onCast}: OrbProps) {
  const Icon = partner !== undefined ? Link2 : kind==="ultimate" && coin ? ultimateIcons[coin] : icons[kind];
  const progress = cooldown ? 1 - cooldown.left / cooldown.total : charge;
  const tipId = useId();
  const [peek, setPeek] = useState(false);
  const timer = useRef<number>();
  const suppress = useRef(false);
  const cancelPress = () => window.clearTimeout(timer.current);
  useEffect(() => cancelPress, []);
  useEffect(() => {
    if (!peek) return;
    const close = () => setPeek(false);
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Tab") close(); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [peek]);

  // Unavailable skills remain focusable so their reason is accessible too.
  return <>
    <button type="button" className="tactic-key" data-skill={kind} data-recommended={recommended}
      data-partner={partner} data-coin={coin} aria-disabled={!!reason} aria-label={label} aria-describedby={tipId}
      onPointerEnter={e => { if (e.pointerType === "mouse") setPeek(true); }}
      onPointerLeave={e => { cancelPress(); if (e.pointerType === "mouse") setPeek(false); }}
      onFocus={e => { if (e.currentTarget.matches(":focus-visible")) setPeek(true); }}
      onBlur={() => setPeek(false)}
      onPointerDown={e => {
        suppress.current = !!reason;
        if (e.button !== 0) return;
        cancelPress();
        timer.current = window.setTimeout(() => {
          suppress.current = true;
          setPeek(true);
        }, 450);
      }}
      onPointerUp={cancelPress} onPointerCancel={cancelPress}
      onContextMenu={e => e.preventDefault()}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") suppress.current = false; }}
      onClick={e => {
        if (reason) setPeek(true);
        if (reason || suppress.current) {
          suppress.current = false;
          return;
        }
        setPeek(false);
        flashOrb(e.currentTarget);
        onCast();
      }}>
      <span className="orb" aria-hidden>
        {!reason && <>
          <svg className="orb-fire" viewBox="0 0 64 64" fill="currentColor">
            <path d="M9 51C-3 37 7 28 1 19Q10 23 10 29C17 19 6 14 18 4Q16 12 24 17C23 9 35 8 33 0Q44 8 40 18Q49 15 48 7C58 18 47 21 55 28Q55 22 63 17C57 31 70 36 55 51Z"/>
            <path d="M8 46Q1 40 4 30L12 36Q16 28 14 19Q21 25 23 18L29 8Q29 18 36 17Q44 16 45 11Q44 20 52 26L53 35L61 27Q62 40 54 47Z"/>
          </svg>
          <span className="orb-embers"/>
        </>}
        <span className="orb-face">
          <Icon className="orb-icon" strokeWidth={2.35}/>
          {progress !== undefined &&
            <svg className="orb-ring" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r="22" pathLength="100" strokeDasharray="100"
                strokeDashoffset={100 * (1 - progress)}/>
            </svg>}
          {cooldown && <span className="orb-time">{cooldown.left}s</span>}
        </span>
        {reason && !cooldown && <span className="orb-lock">{used ? <Check/> : <LockKeyhole/>}</span>}
        {used ? <span className="tactic-cost">{l("Used",kind==="ultimate" ? "Usada" : "Usado")}</span>
          : !!cost && <span className="tactic-cost"><Zap size={12} fill="currentColor"/>{cost}</span>}
      </span>
      <span className="tactic-name">{label}</span>
    </button>
    <span className="orb-tip" role="tooltip" id={tipId} hidden={!peek}>
      <strong>{label}{!!cost && ` · ${cost} ${l("energy","de energía")}`}</strong>
      {hint}
      {reason && <span className="tactic-lock">{reason}</span>}
    </span>
  </>;
}

const basics: Skill[] = ["shield","boost","invert","ultimate"];
const extra: Skill[] = ["freeze","power"];
const situational: Skill[] = ["counter","combo","turn","guard","risk"];
type Props = {
  status: ReturnType<typeof tactics>; fighter: number; asset: number; frame:number; paused:boolean;
  remaining: number; moves: Move[]; use: (skill: Skill, partner?: number) => void; hold: () => void;
  assets: number[]; slot: number; market: boolean;
  trailing:boolean; selectedScore?:bigint; direction?:number; beginner?:boolean; reactionSeconds?:number;
  onGuide:(open:boolean)=>void;
};

export function TacticsConsole({status, fighter, asset, frame, paused, remaining, moves, use, hold, trailing,
  selectedScore = 0n, direction, beginner, reactionSeconds = status.seconds, onGuide, assets, slot, market}: Props) {
  const es = getLang()==="es";
  const {energy,ready,costs,attack} = status;
  const guide = useRef<HTMLDialogElement>(null);
  const [more, setMore] = useState(false);
  const extraId = useId();
  const turn = remaining > 0;
  useEffect(() => { if (turn || attack) setMore(false); }, [turn,attack]);
  const finish = frame >= DUEL_DURATION_S - 10 && !moves.some(m => m.kind==="guard" || m.kind==="risk");
  const combo = !turn && !attack && !finish && ready.combo;
  const last = moves[moves.length-1];
  const hit = attackPenalty(frame,moves).some((n,i) => n && frame === impacts[i]);
  const card = ASSETS[asset];
  const target = direction ? (direction > 0 ? "↓" : "↑") : "";
  const ultimate = effect("ultimate", asset);
  const [name] = (es ? ultimate.es : ultimate.en).split(": ");
  const explain = (k:Skill) => k==="invert" && status.market==="reversal"
    ? marketEffect("reversal",es) : describe(k,asset,es);
  const moveName = (m: Move) => m.partner === undefined ? skillName(m.kind)
    : synergyName(assets[m.index],assets[m.partner],es);
  const running = moves.flatMap(m => {
    const e = effect(m.kind,m.fighter??0);
    const left = Math.min(DUEL_DURATION_S, m.frame + (e.seconds ?? 0)) - frame;
    const applies = m.partner === undefined ? e.team || m.index === slot : m.index === slot || m.partner === slot;
    return left>0 && applies ? [`${moveName(m)} ${left} s`] : [];
  });
  const recommended = paused || finish ? null : turn ? "turn" : attack ? ready.counter ? "counter" : "shield"
    : selectedScore < 0n ? ready.invert ? "invert" : "shield" : ready.ultimate ? "ultimate"
    : combo ? "combo" : selectedScore > 0n ? "boost" : null;

  function prompt() {
    if (paused) return l("Paused","En pausa");
    if (turn) return l(`Choose a card to flip or hold · ${remaining} s`,`Elige una carta para girar o mantener · ${remaining} s`);
    if (attack) {
      const advice = ready.counter ? l("Counter for +1.5 pts","Devuelve +1,5 pts")
        : ready.shield ? l("Use Shield","Usa Escudo") : l("Defense unavailable","Sin defensa disponible");
      return l(`Hit in ${reactionSeconds} s · ${advice}`,`Golpe en ${reactionSeconds} s · ${advice}`);
    }
    if (finish) return l("Team gains & losses until the end","Ganancias y pérdidas del equipo hasta el final");
    if (hit) return l("Enemy hit · −1.5 pts","Golpe rival · −1,5 pts");
    if (last && frame-last.frame < 2) return `✓ ${moveName(last)} · ${fighters[last.fighter ?? fighter]}`;
    if (status.rally>=0 && frame-status.rally<4) return l("Comeback! +15 energy","¡Remontada! +15 de energía");
    if (running.length) return running.join(" · ");
    if (beginner && frame < 5) return l("Tap a card first. Skills only affect new points.","Toca una carta. Solo cambian los puntos futuros.");
    if (selectedScore < 0n && ready.invert) return l(`${card} is negative. Flip to switch sides.`,`${card} va en negativo. Invierte su dirección.`);
    if (selectedScore < 0n && ready.shield) return l(`Shield ${card} against further losses.`,`Usa Escudo para frenar las pérdidas de ${card}.`);
    if (ready.ultimate && !more) return l(`Ultimate ready: ${name} · Once per battle`,`Definitiva lista: ${name} · Una por combate`);
    if (combo) return l("2 positive cards · Team gains ×1.5","2 cartas en positivo · El equipo gana ×1,5");
    if (selectedScore > 0n && ready.boost) return l(`Boost to double new gains on ${card}.`,`Potencia ${card} para duplicar sus ganancias.`);
    if (trailing && ready.invert) return l("Flip a losing card to change direction.","Invierte una carta que vaya en negativo.");
    if (!ready.shield && !ready.boost) return l("Energy refills automatically.","La energía se recarga sola.");
    return l("Tap a card, then choose a skill.","Toca una carta y elige una habilidad.");
  }

  function blocked(k:Skill, wait:number, pair:boolean) {
    if (paused) return l("Paused","En pausa");
    if (pair ? status.pairReady : ready[k]) return "";
    if (wait && (k==="ultimate" || k==="power")) {
      const owner = moves.find(m => m.kind===k)?.fighter;
      return l("Used",k==="ultimate"?"Usada":"Usado") + (owner == null ? "" : ` · ${fighters[owner]}`);
    }
    if (wait) return l(`Cooldown ${wait} s`,`Recarga ${wait} s`);
    if (k==="invert" && !trailing && status.market!=="reversal") return l("Only if behind","Si vas detrás");
    const need = costs[k] - energy;
    if (need>0) return l(`Need +${need}`,`Falta${need===1?"":"n"} ${need}`) + " ⚡";
    return l("One per second","1 por segundo");
  }

  const pairs = more ? pairOptions(assets,slot) : [];
  const button = (k:Skill, pair?:typeof pairs[number]) => {
    const left = status.wait(k);
    const used = left > 0 && (k==="ultimate" || k==="power");
    // Derive the full interval from the accepted cast and the battle clock.
    const cast = left && !used ? moves.reduce((t,m) => m.kind===k ? m.frame : t, 0) : 0;
    const cooldown = left && !used ? {left, total:frame - cast + left} : undefined;
    const suffix = k==="guard" ? l("×0.5","×0,5") : k==="risk" ? "×2"
      : k==="turn" || k==="invert" ? target : "";
    const label = pair?.label ?? [skillName(k),suffix].filter(Boolean).join(" ");
    const hint = pair?.hint ?? explain(k) + (k==="power" ? l(" · Until the end"," · Hasta el final") : "");
    return <BattleOrb key={pair?.partner ?? k} kind={k} label={label} hint={hint} cost={costs[k]}
      charge={k==="ultimate" && !used && energy < costs[k] ? energy / costs[k] : undefined}
      reason={blocked(k,left,!!pair)} used={used} cooldown={cooldown} recommended={!pair && k===recommended}
      partner={pair?.partner} coin={k==="ultimate" ? card : pair?.coin}
      onCast={() => {setMore(false); use(k,pair?.partner);}}/>;
  };
  const entry = (k:Skill) => <li key={k}>
    <b>{skillName(k)}{!!costs[k] && ` · ⚡${costs[k]}`}</b> {explain(k)}
  </li>;
  return <section className="tactics" data-alert={!!attack} aria-label={l("Skills","Habilidades")}>
    <div className="tactic-charge">
      <strong>{card}{direction ? (direction>0 ? " ↑" : " ↓") : ""} · {fighters[fighter]}</strong>
      <meter min={0} max={100} value={energy} aria-label={l("Energy","Energía")}/>
      <b><Zap size={14} fill="currentColor" aria-hidden/>{energy}/100</b>
      {!turn && <button type="button" className="tactic-more" aria-controls={extraId} aria-expanded={more}
        onClick={() => setMore(!more)}>{more ? l("Back","Volver") : l("More","Más")}<ChevronDown size={14} aria-hidden/></button>}
      <button type="button" className="skill-help" aria-label={l("Skill guide","Guía de habilidades")} onClick={() => {
        guide.current?.showModal(); onGuide(true);
      }}><CircleHelp size={19}/></button>
    </div>
    <div className="tactic-prompt">
      <span role="status">{prompt()}</span>
      {attack && button("counter")}
      {combo && button("combo")}
      {finish && <div className="last-call">{button("guard")}{button("risk")}</div>}
    </div>
    {turn ? <div className="last-call">
      {button("turn")}
      <BattleOrb kind="hold" label={l("Hold","Mantener")}
        hint={l("Keep the current direction.","Conserva la dirección actual.")}
        reason={paused ? l("Paused","En pausa") : ""} onCast={hold}/>
    </div> : <>
      {!more && <div className="tactic-keys">{basics.map(k => button(k))}</div>}
      <div className="last-call tactic-extra" id={extraId} hidden={!more}>
        {more && <>
          {extra.map(k => button(k))}
          <div className="pair-keys" role="group" aria-label={l("Synergies","Sinergias")}>
            {pairs.length ? pairs.map(p => button("combo",p))
              : <span>{l("Pairs need different coins.","Usa monedas distintas para formar parejas.")}</span>}
          </div>
        </>}
      </div>
    </>}
    <dialog className="skill-book" ref={guide} onClose={()=>onGuide(false)} aria-label={l("Skill guide","Guía de habilidades")}>
      <button type="button" className="skill-help" aria-label={l("Close","Cerrar")} onClick={() => guide.current?.close()}><X/></button>
      <h3>{l("Battle paused","Combate en pausa")}</h3>
      <p>{l("Pick a card, then a skill. Energy refills on its own. Skills affect future points.",
        "Elige una carta y luego una habilidad. La energía se recarga sola. Las habilidades afectan los próximos puntos.")}</p>
      <p>{l("Flames mean ready. Hover, focus or hold an orb to see its effect without using it.",
        "Las llamas indican que está lista. Pasa el cursor, enfoca o mantén pulsado un orbe para ver su efecto sin usarlo.")}</p>
      <strong>{card} · {fighters[fighter]}</strong>
      <ul>{basics.map(entry)}</ul>
      <p>{l("One ultimate and one card power per battle. Durations and cooldowns follow the battle clock.",
        "Una definitiva y un poder de carta por combate. Las duraciones y recargas siguen el reloj del combate.")}</p>
      <details>
        <summary>{l("More skills and special moments","Más habilidades y momentos clave")}</summary>
        <ul>{extra.map(entry)}{situational.map(entry)}</ul>
      </details>
      <details>
        <summary>{l("Pair synergies","Sinergias de pareja")}</summary>
        <SynergyList assets={assets} guide/>
      </details>
      {market && <details>
        <summary>{l("Market events","Eventos del mercado")}</summary>
        <p>{l("Three ticks of warning, then six ticks of play. Your score never changes just because an event starts.",
          "Tres pulsos de aviso y seis de efecto. El evento por sí solo no cambia tus puntos.")}</p>
        <ul>{(["bull","bear","storm","freeze","reversal"] as const).map(k =>
          <li key={k}><b>{marketLabel(k,es)}</b> {marketEffect(k,es)}</li>)}</ul>
      </details>}
      <button type="button" className="btn btn--primary" onClick={() => guide.current?.close()}>{l("Back to battle","Volver al combate")}</button>
    </dialog>
  </section>;
}
