import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { simulate, tactical, type Hand, type Move, type Rule, type Scenario } from "../lib/arcade";
import { DUEL_DURATION_S } from "../lib/config";
import { confetti, playSkill, sfx } from "../lib/fx";
import { getLang } from "../lib/i18n";
import { fetchPrices, fmtPts, toNumber } from "../lib/prices";
import { synergy, synergyName } from "../lib/synergies";
import { local as l } from "./CardView";
import { tactics, type Skill } from "../lib/tactics";
import { TacticsConsole, skillName } from "./TacticsConsole";
import { fighters } from "./FighterStage";
import { LiveDuel } from "./LiveDuel";
import { modeName } from "./ProfileContext";

export const abilities = () => [
  [l("Rebirth", "Renacimiento"), l("Halves losses", "Pérdidas a la mitad")],
  [l("Stampede", "Estampida"), l("Gains ×1.5", "Ganancias ×1,5")],
  [l("Inversion", "Inversión"), l("Reverse direction", "Invierte la dirección")],
  [l("Overload", "Sobrecarga"), l("Gains and losses ×2", "Ganancias y pérdidas ×2")],
  [l("Toxic shield", "Escudo tóxico"), l("Absorb up to 5 negative points per segment", "Absorbe hasta 5 puntos negativos por tramo")],
];

type Props = {
  mode: Rule;
  round: Scenario;
  hand: Hand;
  opponent?: Hand;
  id: string;
  stage?: number;
  arena?: number;
  skins?: number[];
  boss?: number;
  beginner?: boolean;
  opponentName?: string;
  lessonPaused?: boolean;
  onDone: (won: boolean, battle: ReturnType<typeof simulate>) => void;
  onRematch?: () => void;
  children?: ReactNode;
};

// A market second is one sample. At normal pace the 60 samples take 84s,
// plus a six-second decision at halftime. Never accelerate a reaction window.
const normalTick = 1400;
const blocked = (combat = true) => document.hidden || !!document.querySelector(combat ? "dialog[open], .cinema" : "dialog[open]");

function CoachTip({frame, energy, resume, disable}: {
  frame:number; energy:number; resume:()=>void; disable:()=>void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const box = ref.current!;
    box.showModal();
    return () => box.close();
  }, []);
  const [title,body] = frame === 12 ? [
    l("Incoming hit", "¡Se acerca un golpe!"),
    energy >= 20 ? l("Counter to block and earn 1.5 points. Shield also blocks the hit and protects the selected card.",
      "Contraataca para bloquear y ganar 1,5 puntos. El escudo también bloquea y protege la carta elegida.")
      : l("Shield costs 15 energy and blocks this hit. Energy refills by 3 each market second.",
        "El escudo cuesta 15 de energía y bloquea el golpe. Recuperas 3 por segundo de mercado."),
  ] : frame === 30 ? [
    l("Halfway there", "Mitad del duelo"),
    l("Tap a card, then flip its prediction for free or hold. Keep every point you already scored.",
      "Toca una carta y elige si inviertes su predicción gratis o la mantienes. Conservas los puntos que ya ganaste."),
  ] : [
    l("Final decision", "Última decisión"),
    l("Protect halves future gains and losses. Risk doubles both. You can also keep playing without choosing.",
      "Proteger reduce a la mitad las próximas ganancias y pérdidas. Arriesgar duplica ambas. También puedes seguir sin elegir."),
  ];
  return <dialog ref={ref} className="coach-tip" aria-labelledby="tip-title" onCancel={resume}>
    <small>{l("Clock paused","Reloj en pausa")} · ⚡ {energy}/100</small>
    <h3 id="tip-title">{title}</h3>
    <p>{body}</p>
    <button className="btn btn--primary" onClick={resume}>{l("Continue","Continuar")}</button>
    <button className="btn btn--ghost" onClick={disable}>{l("Turn off tips","Seguir sin consejos")}</button>
  </dialog>;
}

export function PracticeBattle({mode, round:seed, hand, opponent = seed.bot, id, stage = 1, arena = 0, skins, boss,
  opponentName, beginner=false, lessonPaused = false, onDone, onRematch, children}: Props) {
  const pulse = mode==="pulse";
  const [sample, setSample] = useState({round:seed, published:seed.start});
  const [delayed,setDelayed] = useState(false);
  const base = pulse ? sample.round : seed;
  const round = useMemo(() => ({
    ...base, market: tactical(mode) && base.market !== false,
  }), [base, mode]);
  const [replayFrame, setFrame] = useState(0);
  const frame = pulse ? round.prices.length - 1 : replayFrame;
  const [manualPause, setPaused] = useState(false);
  const [reading,setReading] = useState(false);
  const [inputs, setMoves] = useState<Move[]>([]);
  const [remaining, setRemaining] = useState(6);
  const [tips,setTips] = useState(beginner);
  const [readTip,setReadTip] = useState(-1);
  const [speed, setSpeed] = useState(tactical(mode) ? 1 : 4);
  const [slot, select] = useState(0);
  const done = frame === DUEL_DURATION_S;
  const turn = tactical(mode) && frame === 30 && remaining > 0;
  const lesson = mode === "lesson";
  const battle = useMemo(() => {
    const result = simulate(round,hand,opponent,frame,inputs);
    if (!done) return result;
    const review = { round, hand, opponent, moves: result.log.accepted };
    return { ...result, replay: { ...result.replay, review } };
  },[round,hand,opponent,frame,inputs,done]);
  const moves = battle.log.accepted;
  const won = battle.duel.winner === 1;
  const passive = done && tactical(mode) ? simulate(round,hand,opponent,frame,[]).duel.score_a : null;
  const survival = mode === "survival";
  const rival = opponentName ?? (mode === "boss" ? boss===5 ? "NEXUS Ω" : fighters[boss ?? 5] : survival ? `NEXUS ${stage}` : "NEXUS");
  const proceed = () => onDone(won, battle);
  const action = lesson ? l("Continue", "Continuar")
    : survival && won && stage < 5 ? l("Next rival", "Siguiente rival")
    : l("Back to modes", "Volver a modos");
  const {trailing} = battle;
  const status = tactics(frame,moves,battle.replay.side.lines.map(line => line.damage),trailing,battle.log,slot);
  const assets = hand.cards.map(card => card.asset);
  const fighter = hand.cards[slot].asset;
  const attack = tactical(mode) && status.attack;
  const tip = tips && frame !== readTip && (frame===12 && attack || frame===30 || frame===50);
  const paused = lesson ? lessonPaused : manualPause || tip || reading;
  const warning = battle.replay.events.some(e => e.warn <= frame && frame < e.start);
  const normalPace = attack || turn || warning || (tactical(mode) && frame >= 50);
  const pace = normalPace ? 1 : speed;
  const tickMs = tactical(mode) ? normalTick/pace : 1000/pace;
  const reactionSeconds = Math.ceil(status.seconds * normalTick/1000);
  useEffect(() => { if (attack) playSkill("alert"); }, [attack]);
  const useMove = (kind: Skill, partner?: number) => {
    const ready = partner === undefined ? status.ready[kind]
      : kind === "combo" && status.pairReady && synergy(fighter,assets[partner]);
    if (paused || done || !tactical(mode) || !ready || turn !== (kind === "turn")) return;
    const locked = Number(battle.replay.side.lines[slot].damage);
    setMoves(old => old.some(m => m.frame === frame) ? old : [...old, { index:slot, frame, locked, kind, fighter, partner }]);
    if (turn) setRemaining(0);
    playSkill(kind);
  };
  useEffect(() => {
    if (tactical(mode)) document.querySelector(".practice-bar")?.scrollIntoView({block:"start"});
    else window.scrollTo(0, 0);
    sfx.deal();
  }, []);
  useEffect(() => {
    if (paused || done || (pulse && !turn)) return;
    const timer = setInterval(() => {
      if (blocked(tactical(mode))) return;
      if (turn) setRemaining(n => Math.max(0, n - 1));
      else setFrame(n => Math.min(n + 1, DUEL_DURATION_S));
    }, turn ? 1000 : tickMs);
    return () => clearInterval(timer);
  }, [paused, done, turn, tickMs, pulse, mode]);
  // Practice on fresh observations only. Never fill a stale or missing sample
  // with a replay price or advance while a request is still outstanding.
  useEffect(() => {
    if (!pulse || paused || turn || done) return;
    let stopped = false;
    let timer: number;
    const read = async () => {
      const started = performance.now();
      if (!blocked()) {
        const tick = await fetchPrices().catch(() => null);
        if (stopped) return;
        if (!blocked()) {
          if (!tick || tick.publishTime <= sample.published) {
            setDelayed(!tick || Date.now()/1000 - sample.published > 3);
          } else {
            setDelayed(false);
            setSample({published:tick.publishTime,round:{
              ...round, prices:[...round.prices,tick.prices],
              history:round.history.map((rows,i) => [...rows,{t:round.start+frame+1,p:toNumber(tick.prices[i],i)}]),
            }});
          }
        }
      }
      timer = window.setTimeout(read,Math.max(250,normalTick-(performance.now()-started)));
    };
    timer = window.setTimeout(read,normalTick);
    return () => {stopped=true; window.clearTimeout(timer);};
  },[pulse,paused,turn,done,sample,frame,round]);
  useEffect(() => {
    if (turn) sfx.reveal(2);
    if (!done) return;
    if (won) { sfx.win(); confetti(45); }
    else if (battle.duel.winner === 2) sfx.lose();
  }, [turn, done]);

  const powerControls = tactical(mode) && !done && <TacticsConsole status={status} asset={hand.cards[slot].asset}
    assets={assets} slot={slot} market={round.market}
    fighter={fighter} frame={frame} paused={paused} remaining={turn ? remaining : 0} moves={moves}
    selectedScore={battle.replay.side.lines[slot].damage} direction={battle.duel.deck_a[slot].direction}
    beginner={tips} reactionSeconds={reactionSeconds} onGuide={setReading}
    use={useMove} hold={() => setRemaining(0)} trailing={trailing}/>;

  return <section className="practice">
    {tip && <CoachTip frame={frame} energy={status.energy} resume={()=>setReadTip(frame)} disable={()=>setTips(false)}/>}
    {!lesson && <div className="arc-row practice-bar">
      <strong>{modeName(mode)}{survival ? ` · ${stage}/5` : ""}</strong>
      <small>{pulse ? l("MagicBlock · fresh samples","MagicBlock · muestras nuevas") : l("Recorded · market clock","Histórico · reloj de mercado")}</small>
      {delayed && <span role="status">{l("Waiting for quotes…","Esperando precios…")}</span>}
      {!done && <>
          {!pulse && <button className="btn" disabled={normalPace}
            onClick={() => setSpeed(s => s === 4 ? 1 : s * 2)}
            aria-label={l("Speed","Velocidad")}>{pace}×</button>}
        <button className="btn" onClick={() => setPaused(!paused)} aria-label={paused ? l("Resume","Continuar") : l("Pause","Pausar")}>
          {paused ? <Play size={16}/> : <Pause size={16}/>}
        </button>
      </>}
    </div>}
    <LiveDuel {...battle} busy={null} onDone={proceed} onRematch={onRematch} onCancel={proceed} onSettle={proceed} onExpire={proceed}
      practice={{mode, id, rival, initial:hand.deck, action, moves, paused, powerControls, challengeDay:round.day,
        arena, skins, boss, slot, select: tactical(mode) && !done ? i => {select(i); playSkill("swap");} : undefined,
        warning: attack ? reactionSeconds : 0, turn}}>
      {lesson && !done && <div className="coach-line" role="status">
        {paused ? l("Paused. Resume when you’re ready.", "En pausa. Reanuda cuando quieras.")
          : frame < 20 ? l("Your score is on the left. NEXUS is on the right.", "Tus puntos están a la izquierda. Los de NEXUS, a la derecha.")
          : frame < 40 ? (hand.deck[1].direction > 0
            ? l("Watch BTC. You picked Up, so you score if it rises.", "Mira BTC. Elegiste Sube: sumas puntos si sube.")
            : l("Watch BTC. You picked Down, so you score if it falls.", "Mira BTC. Elegiste Baja: sumas puntos si baja."))
          : l("Only the final prices count. The higher total at 0 s wins.", "Solo cuentan los precios finales. Gana quien tenga más puntos al llegar a 0 s.")}
      </div>}
      {passive !== null && <div className="coach-line">
        {l("Without your actions","Sin tus acciones")}: {fmtPts(passive)} · {l("Your impact","Tu impacto")}:{" "}
        <strong className={battle.duel.score_a>=passive ? "pos" : "neg"}>{fmtPts(battle.duel.score_a-passive)} pts</strong>
      </div>}
      {done && !!moves.length && <div className="action-trace">{moves.map(m => {
        const asset = hand.cards[m.index].asset;
        const name = m.partner === undefined ? skillName(m.kind) : synergyName(asset,assets[m.partner],getLang()==="es");
        return <span key={m.frame}>{m.frame}s · {fighters[m.fighter ?? asset]} · {name}
          {m.frame > 0 && ` · ${fmtPts(BigInt(m.locked))} ${l("pts before","pts antes")}`}</span>;
      })}</div>}
      {done && survival && <div className="coach-line">{won ? (stage === 5 ? l("All five defeated!", "¡Venciste a los cinco!") : l("Round cleared!", "¡Ronda superada!"))
        : l(`Run over · ${stage - 1}/5`, `Fin de la racha · ${stage - 1}/5`)}</div>}
      {done && children}
    </LiveDuel>
  </section>;
}
