import { useEffect, useId, useRef, useState } from "react";
import { ArrowDownUp, ChevronDown, CircleHelp, Crosshair, Flame, Shield, ShieldCheck, Snowflake, Sparkles, Swords, X, Zap } from "lucide-react";
import { type Skill, attackPenalty, describe, effect, impacts, type tactics } from "../lib/tactics";
import type { Move } from "../lib/arcade";
import { ASSETS, DUEL_DURATION_S } from "../lib/config";
import { getLang } from "../lib/i18n";
import { marketEffect, marketLabel } from "../lib/marketEvents";
import { synergyName } from "../lib/synergies";
import { local as l } from "./CardView";
import { fighters } from "./FighterStage";
import { PairKeys, SynergyList } from "./Synergies";
import "../styles/tactics.css";

const icons = {
  shield: Shield, boost: Zap, invert: ArrowDownUp, freeze: Snowflake, combo: Swords,
  counter: Crosshair, ultimate: Flame, power: Sparkles, guard: ShieldCheck, risk: Flame, turn: ArrowDownUp,
};
export function skillName(kind: Skill) {
  return ({
    shield: l("Shield","Escudo"), boost: l("Boost","Potenciar"), invert: l("Flip","Invertir"),
    freeze: l("Freeze","Congelar"), combo:"Combo", counter:l("Counter","Contraataque"),
    power:l("Power","Poder"), ultimate:l("Ultimate","Definitiva"), turn:l("Free flip","Giro gratis"),
    guard:l("Protect","Proteger"), risk:l("Risk","Arriesgar"),
  })[kind];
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
  const [name, bonus] = (es ? ultimate.es : ultimate.en).split(": ");
  const explain = (k:Skill) => k==="invert" && status.market==="reversal"
    ? marketEffect("reversal",es) : describe(k,asset,es);
  const moveName = (m: Move) => m.partner === undefined ? skillName(m.kind)
    : synergyName(assets[m.index],assets[m.partner],es);
  const label = (k:Skill) => k==="ultimate" ? `${skillName(k)} · ${name}`
    : k==="power" ? l("Card power","Poder de carta") : skillName(k);
  const running = moves.flatMap(m => {
    const e = effect(m.kind,m.fighter??0);
    const left = Math.min(DUEL_DURATION_S, m.frame + (e.seconds ?? 0)) - frame;
    const applies = m.partner === undefined ? e.team || m.index === slot : m.index === slot || m.partner === slot;
    return left>0 && applies ? [`${moveName(m)} ${left} s`] : [];
  });
  const recommended = paused || finish ? null : turn ? "turn" : attack ? ready.counter ? "counter" : "shield"
    : selectedScore < 0n ? ready.invert ? "invert" : "shield" : combo ? "combo"
    : ready.ultimate ? "ultimate" : selectedScore > 0n ? "boost" : null;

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
    if (combo) return l("2 positive cards · Team gains ×1.5","2 cartas en positivo · El equipo gana ×1,5");
    if (ready.ultimate) return l(`${name} ready · One ultimate per battle`,"Definitiva lista · Un uso por combate");
    if (selectedScore > 0n && ready.boost) return l(`Boost to double new gains on ${card}.`,`Potencia ${card} para duplicar sus ganancias.`);
    if (trailing && ready.invert) return l("Flip a losing card to change direction.","Invierte una carta que vaya en negativo.");
    if (!ready.shield && !ready.boost) return l("Energy refills automatically.","La energía se recarga sola.");
    return l("Tap a card, then choose a skill.","Toca una carta y elige una habilidad.");
  }

  function blocked(k:Skill, pair = false) {
    if (paused) return l("Paused","En pausa");
    if (pair ? status.pairReady : ready[k]) return "";
    const wait = status.wait(k);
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

  const hints: Partial<Record<Skill,string>> = {
    shield:l("No losses","Sin pérdidas"), boost:l("Gains ×2","Ganancias ×2"),
    invert:target ? l(`Switch to ${target}`,`Cambiar a ${target}`) : l("Switch sides","Cambia de lado"),
    ultimate:bonus, freeze:l("Lock score","Fija los puntos"), power:explain("power"),
    guard:l("×0.5","×0,5"), risk:"×2", turn:target,
  };
  const button = (k:Skill) => {
    const Icon = icons[k];
    const reason = blocked(k);
    const seconds = effect(k,asset).seconds;
    const duration = seconds ? `${seconds} s` : k==="invert" ? l("Instant","Inmediato")
      : k==="power" ? l("To end","Hasta el final") : "";
    const description = [k==="power"?label(k):skillName(k), `${costs[k]} ${l("energy","de energía")}`, explain(k), reason].filter(Boolean).join(" · ");
    return <button key={k} type="button" className="tactic-key" data-skill={k} data-recommended={k===recommended} title={description}
      aria-label={description} disabled={paused || !ready[k]}
      onClick={() => {setMore(false); use(k);}}>
      <span className="tactic-name"><Icon size={18} aria-hidden/>{label(k)}</span>
      {!!costs[k] && <span className="tactic-cost">
        <Zap size={13} fill="currentColor" aria-hidden/>{costs[k]}{duration && <span>· {duration}</span>}
      </span>}
      {reason && <span className="tactic-lock">{reason}</span>}
      {hints[k] && (!reason || k==="ultimate") && <span className="tactic-hint">{hints[k]}</span>}
    </button>;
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
      {button("turn")}<button type="button" className="tactic-key" disabled={paused} onClick={hold}>{l("Hold","Mantener")}</button>
    </div> : <>
      {!more && <div className="tactic-keys">{basics.map(button)}</div>}
      <div className="last-call tactic-extra" id={extraId} hidden={!more}>
        {extra.map(button)}
        <PairKeys assets={assets} slot={slot} reason={blocked("combo",true)}
          cast={partner => {setMore(false); use("combo",partner);}}/>
      </div>
    </>}
    <dialog className="skill-book" ref={guide} onClose={()=>onGuide(false)} aria-label={l("Skill guide","Guía de habilidades")}>
      <button type="button" className="skill-help" aria-label={l("Close","Cerrar")} onClick={() => guide.current?.close()}><X/></button>
      <h3>{l("Battle paused","Combate en pausa")}</h3>
      <p>{l("Pick a card, then a skill. Energy refills on its own. Skills affect future points.",
        "Elige una carta y luego una habilidad. La energía se recarga sola. Las habilidades afectan los próximos puntos.")}</p>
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
