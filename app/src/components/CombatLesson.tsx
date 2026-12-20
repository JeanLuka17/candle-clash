import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp, ArrowLeft, ArrowRight, Check, Crosshair, FastForward, Flame,
  Hand, Shield, ShieldCheck, Snowflake, Sparkles, Swords, Zap,
} from "lucide-react";
import type { Move } from "../lib/arcade";
import { ASSETS, DUEL_DURATION_S } from "../lib/config";
import { sfx } from "../lib/fx";
import { getLang } from "../lib/i18n";
import { combatLog, describe, effect, tactics } from "../lib/tactics";
import { guardians, local as l } from "./CardView";
import { ArcadeTerms } from "./MatchReview";
import { skillName } from "./TacticsConsole";
import "../styles/combat-lesson.css";

const icons = {
  shield: Shield, boost: Zap, invert: ArrowDownUp, counter: Crosshair,
  combo: Swords, turn: ArrowDownUp, ultimate: Flame, guard: ShieldCheck, risk: Flame,
  freeze: Snowflake, power: Sparkles,
};
type Action = keyof typeof icons;
const deck = [0, 1, 2];
type Drill = {
  kind: Action | "select" | "energy";
  frame: number;
  target?: number;
  choices?: Action[];
  title: string;
  intro: string;
  result: string;
};

function drills(selected: number): Drill[] {
  return [
    {
      kind: "select", frame: 0, target: 1,
      title: l("Bring Aurum into battle", "Lleva a Aurum al combate"),
      intro: l("Each card has a fighter. Tap Bitcoin (BTC) to make Aurum your active fighter.",
        "Cada carta tiene un luchador. Toca Bitcoin (BTC) para activar a Aurum."),
      result: l("BTC = Aurum. Your next skill will affect this card.",
        "BTC = Aurum. Tu próxima habilidad actuará sobre esta carta."),
    },
    {
      kind: "energy", frame: 0,
      title: l("Charge your energy", "Recarga tu energía"),
      intro: l("Your team starts with 30 energy and gains 3 per second, up to 100. Fast-forward five seconds.",
        "Tu equipo empieza con 30 de energía y recupera 3 por segundo, hasta 100. Avanza cinco segundos."),
      result: l("30 + 15 = 45. That’s enough for an Ultimate! Each skill shows its energy cost.",
        "30 + 15 = 45. ¡Ya te alcanza para una definitiva! Cada habilidad indica su coste de energía."),
    },
    {
      kind: "shield", frame: 5, target: 1, choices: ["shield", "boost"],
      title: l("Shield your card", "Protege tu carta"),
      intro: l("You picked Up, but BTC is falling. Shield blocks losses for 6 seconds and stops an incoming hit.",
        "Elegiste Sube, pero BTC cae. Escudo bloquea pérdidas durante 6 segundos y frena el golpe rival."),
      result: l("Blocked! Aurum loses 0 points instead of 2. Earlier points stay put.",
        "¡Bloqueado! Aurum pierde 0 puntos en vez de 2. Los puntos anteriores se mantienen."),
    },
    {
      kind: "boost", frame: 11, target: 0, choices: ["shield", "boost"],
      title: l("Double your gains", "Duplica tus ganancias"),
      intro: l("SOL is rising as predicted. Switch to Helion and use Boost to double new gains for 6 seconds.",
        "SOL sube como predijiste. Cambia a Helion y usa Potenciar para duplicar las nuevas ganancias durante 6 segundos."),
      result: l("Helion earns +4 instead of +2. Boost only doubles gains.",
        "Helion suma +4 en vez de +2. Potenciar solo duplica las ganancias."),
    },
    {
      kind: "invert", frame: 15, target: 1, choices: ["boost", "invert"],
      title: l("Flip while behind", "Invertir si vas perdiendo"),
      intro: l("You trail 2–8 and BTC keeps falling. Only the team behind can use Flip. Switch BTC to Down.",
        "Pierdes 2 a 8 y BTC sigue cayendo. Solo si vas perdiendo puedes usar Invertir. Cambia BTC a Baja."),
      result: l("BTC ↓ now earns points if it falls. You keep your earlier score.",
        "Ahora BTC ↓ suma si baja. Conservas los puntos anteriores."),
    },
    {
      kind: "counter", frame: 16, choices: ["shield", "counter"],
      title: l("Strike back", "Devuelve el golpe"),
      intro: l("An attack is coming! During the warning, Counter blocks a 1.5-point hit and earns you 1.5 points.",
        "¡Viene un ataque! Durante el aviso, Contraataque evita un golpe de 1,5 puntos y te da 1,5 puntos."),
      result: l("Hit avoided! +1.5 points for your team.", "¡Golpe evitado! +1,5 puntos para tu equipo."),
    },
    {
      kind: "combo", frame: 24, choices: ["combo"],
      title: l("Link two cards", "Combina dos cartas"),
      intro: l("Two positive scores (SOL and BTC) unlock Combo: team gains ×1.5 for 6 seconds.",
        "Dos cartas en positivo (SOL y BTC) activan Combo: ganancias del equipo ×1,5 durante 6 segundos."),
      result: l("A new +2 becomes +3, even for ETH.", "Un nuevo +2 se convierte en +3, incluso para ETH."),
    },
    {
      kind: "turn", frame: 30, target: 1, choices: ["turn"],
      title: l("Free flip at 30 s", "Giro gratis a los 30 s"),
      intro: l("At 30 seconds you can flip one card for free, even if you’re ahead. BTC is climbing. Switch it to Up.",
        "En el segundo 30 puedes girar una carta gratis, incluso si vas ganando. BTC sube. Cámbiala a Sube."),
      result: l("BTC ↑ scores on rises again. No energy spent.", "BTC ↑ vuelve a sumar si sube. No gastaste energía."),
    },
    {
      kind: "ultimate", frame: 45, choices: ["ultimate"],
      title: l("Your Ultimate", "Tu Definitiva"),
      intro: l("Each card has a unique Ultimate. Tap your cards to compare, then use one. Only one per duel!",
        "Cada carta tiene su Definitiva. Toca las cartas para comparar y usa una. ¡Solo una por duelo!"),
      result: [
        l("Rebirth turns −2 into +1 and adds another 1.5 points.", "Renace convierte −2 en +1 y añade 1,5 puntos extra."),
        l("Gold rush turns a new +2 into +6 points.", "Fiebre de oro convierte un nuevo +2 en +6 puntos."),
        l("Mirror turns −2 into +2. You score either way.", "Espejo convierte −2 en +2. Sumas en ambos sentidos."),
      ][selected],
    },
    {
      kind: "power", frame: 53, target: 1, choices: ["power","freeze"],
      title: l("More skills", "Más habilidades"),
      intro: l("In battle, More reveals two skills. Freeze locks a card’s points for 5 s. Card power is unique and can be used once. Try either on BTC.",
        "En combate, «Más» muestra dos opciones. Congelar fija los puntos por 5 s. Poder es único de cada carta y se usa una vez. Prueba uno en BTC."),
      result: l("Stampede: Aurum earns +3 instead of +2 for the rest of the duel.",
        "Estampida: Aurum suma +3 en vez de +2 hasta el final del duelo."),
    },
    {
      kind: "guard", frame: 56, choices: ["guard", "risk"],
      title: l("The final decision", "La decisión final"),
      intro: l("Last 10 seconds! Protect halves team gains and losses. Risk doubles both. Choose once, for free.",
        "¡Últimos 10 segundos! Proteger reduce a la mitad lo que gana y pierde tu equipo. Arriesgar duplica ambas cosas."),
      result: l("Until the end, +4 becomes +2 and −4 becomes −2.", "Hasta el final, +4 pasa a +2 y −4 a −2."),
    },
  ];
}

export function CombatLesson({ onComplete, onBack }: { onComplete: () => void; onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(0);
  const [charged, setCharged] = useState(false);
  const [moves, setMoves] = useState<Move[]>([]);
  const [retry, setRetry] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const steps = drills(selected);
  const drill = steps[step];
  const launch = !drill;
  const kind = drill?.kind;
  const frame = kind === "energy" && charged ? 5 : drill?.frame ?? DUEL_DURATION_S;
  const cast = moves.find(m => m.frame === frame);
  const target = drill?.target;
  const needsCard = target !== undefined && target !== selected;
  const done = kind === "select" ? !needsCard : kind === "energy" ? charged : !!cast;
  const es = getLang() === "es";

  // The clock jumps between playable moments. Replay casts to keep the real
  // energy cap, cooldowns and one-off comeback charge for the 2–8 example.
  const scores = kind === "combo" ? [300n, 200n, -100n] : [0n, 0n, 0n];
  const log = combatLog(frame, moves, deck.length, undefined, t => t === 15);
  const status = tactics(frame, moves, scores, kind === "invert", log);
  const ultimate = describe("ultimate", selected, es);

  useEffect(() => {
    const bounds = panel.current?.getBoundingClientRect();
    if (bounds && bounds.bottom + window.scrollY > window.innerHeight) {
      panel.current?.scrollIntoView({ block: "start" });
    } else window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    if (retry || done) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [retry, done]);

  function back() {
    if (!step) return onBack();
    sfx.tap();
    const previous = steps[step - 1];
    const prior = moves.filter(m => m.frame < previous.frame);
    setMoves(prior);
    setSelected(prior[prior.length - 1]?.index ?? (step === 1 ? 0 : 1));
    setCharged(false);
    setRetry(false);
    setStep(step - 1);
  }

  function advance() {
    if (launch) return onComplete();
    sfx.tap();
    if (!done) {
      setRetry(true);
      const next = panel.current?.querySelector<HTMLButtonElement>("[data-next=true]");
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: "nearest" });
      return;
    }
    setRetry(false);
    setStep(step + 1);
  }

  function play(action: Action) {
    if (done) return;
    if (needsCard || !status.ready[action] || (action !== kind && kind !== "guard" && kind !== "power")) {
      sfx.tap();
      setRetry(true);
      return;
    }
    sfx.impact(selected);
    setRetry(false);
    setMoves([...moves, { kind: action, frame, index: selected, fighter: selected, locked: 0 }]);
  }

  const prompt = needsCard ? l(`Tap ${ASSETS[target]} · ${guardians[target]}.`,
    `Toca ${ASSETS[target]} · ${guardians[target]}.`)
    : kind === "energy" ? l("Tap Advance 5 s.", "Toca Avanzar 5 s.")
    : kind === "guard" ? l("Protect or Risk?", "¿Proteger o Arriesgar?")
    : kind === "power" ? l("Power or Freeze?", "¿Poder o Congelar?")
    : kind === "counter" && retry ? l("Shield only blocks. Try Counter.", "Escudo solo bloquea. Usa Contraataque.")
    : kind === "select" || launch ? ""
    : l(`Tap ${skillName(kind)}.`, `Toca ${skillName(kind)}.`);
  const result = cast?.kind === "freeze" ? l("BTC neither gains nor loses points for 5 s.", "BTC no suma ni pierde puntos durante 5 s.")
    : cast?.kind === "risk" ? l("Until the end, +4 becomes +8 and −4 becomes −8.",
    "Hasta el final, +4 pasa a +8 y −4 a −8.") : drill?.result;

  return <section className="arc-panel combat-lesson" ref={panel} aria-labelledby="combat-title">
    <div className="combat-nav">
      <button type="button" className="btn btn--ghost" onClick={back}><ArrowLeft aria-hidden/>{l("Back", "Atrás")}</button>
      <b id="combat-step">{l("CHAPTER", "CAPÍTULO")} {launch ? 3 : 2}{!launch && ` · ${l("Combat", "Combate")}`}</b>
      {!launch && <><progress max={steps.length} value={step + 1} aria-label={l("Chapter progress", "Progreso del capítulo")}/>
        <span>{step + 1}/{steps.length}</span></>}
    </div>
    <h3 id="combat-title" ref={heading} tabIndex={-1} aria-describedby="combat-step">
      {launch ? l("Beginner match", "Partida principiante") : drill.title}
    </h3>
    {launch ? <>
      <div className="combat-team" aria-hidden>
        {deck.map(id => <img key={id} src={`/fighters/${id}.svg#strike`} alt=""/>)}
      </div>
      <p>{l("Your three cards are ready to face NEXUS. Tap a card, watch your energy and use your skills. The higher score wins.",
        "Tus tres cartas ya están listas para enfrentarse a NEXUS. Toca una carta, vigila tu energía y usa tus habilidades. Gana quien sume más puntos.")}</p>
      <ArcadeTerms mode="training"/>
      <p className="combat-ready">{l("Continue to start the beginner match.", "Pulsa Continuar para iniciar la partida principiante.")}</p>
    </> : <>
      <p>{drill.intro}</p>
      <div className="combat-board">
        <div className="combat-cards" role="group" aria-label={l("Your cards", "Tus cartas")}>
          {deck.map(id => {
            const active = id === selected;
            const down = moves.filter(m => m.index === id && effect(m.kind, id).reverse).length % 2 === 1;
            const pose = active && cast ? cast.kind === "shield" || cast.kind === "guard" ? "#guard" : "#strike" : "";
            return <button key={id} type="button" aria-pressed={active} data-next={needsCard && id === target}
              disabled={kind !== "select" && (done || (target === undefined && kind !== "ultimate"))}
              onClick={() => {
                sfx.tap();
                setSelected(id);
                setRetry(target !== undefined && id !== target);
              }}>
              <img src={`/fighters/${id}.svg${pose}`} alt="" draggable={false}/>
              <b>{ASSETS[id]} {down ? "↓" : "↑"}</b>
              <span>{guardians[id]}</span>
              {kind === "combo" && <strong className={scores[id] > 0 ? "pos" : "neg"}>
                {scores[id] > 0 ? "+" : ""}{Number(scores[id]) / 100} pts
              </strong>}
            </button>;
          })}
        </div>
        <div className="combat-meter">
          <span>{frame} s</span><Zap aria-hidden size={16} fill="currentColor"/>
          <meter aria-label={l("Energy", "Energía")} min={0} max={100} value={status.energy}/>
          <b>{status.energy}/100</b>
        </div>
        {kind === "invert" && <b className="combat-event">{l("Comeback! +15 energy", "¡Remontada! +15 de energía")}</b>}
        {kind === "counter" && !done && <b className="combat-event attack">{l("Incoming hit", "Golpe rival")} · {status.seconds} s</b>}
        {kind === "ultimate" && !done && <p className="combat-preview">{guardians[selected]} · {ultimate}</p>}
        {kind === "energy" && <button type="button" className="btn" data-next={!done} disabled={done}
          onClick={() => { sfx.tap(); setCharged(true); setRetry(false); }}>
          <FastForward aria-hidden size={18}/>{l("Advance 5 s", "Avanzar 5 s")}
        </button>}
        {drill.choices && <div className="combat-keys">
          {drill.choices.map(action => {
            const Icon = icons[action];
            return <button type="button" key={action} data-skill={action} disabled={done}
              data-next={!done && !needsCard && action === kind} data-played={cast?.kind === action}
              onClick={() => play(action)}>
              <Icon aria-hidden size={18}/><span>{skillName(action)}</span>
              <b><Zap aria-hidden size={13} fill="currentColor"/>{status.costs[action]}</b>
            </button>;
          })}
        </div>}
        <div className="combat-feedback" ref={feedback} role="status" aria-atomic="true" data-done={done} data-retry={retry}>
          {done ? <><Check aria-hidden size={20}/>{result}</>
            : <><Hand aria-hidden size={18}/>{retry && kind !== "counter" && l("Try again. ", "Prueba otra vez. ")}{prompt}</>}
        </div>
        {kind === "ultimate" && <div className="combat-examples">
          {[3, 4].map(id => <div key={id}>
            <img src={`/fighters/${id}.svg`} alt=""/>
            <span><b>{ASSETS[id]} · {guardians[id]}</b> — {describe("ultimate", id, es)}</span>
          </div>)}
        </div>}
      </div>
    </>}
    <div className="combat-actions">
      <button type="button" className="btn btn--primary" onClick={advance}>
        {l("Continue", "Continuar")}{launch ? <Swords aria-hidden/> : <ArrowRight aria-hidden/>}
      </button>
    </div>
  </section>;
}
