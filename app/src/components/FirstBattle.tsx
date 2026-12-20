import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import {
  ArrowLeft, ArrowRight, Check, CircleHelp, Pause, Play,
  RotateCcw, ShieldCheck, Swords, TrendingDown, TrendingUp,
} from "lucide-react";
import { scenario, type Hand, type simulate } from "../lib/arcade";
import { ASSETS, fmtPower } from "../lib/config";
import { sfx } from "../lib/fx";
import { cardDamage, fmtPrice, fmtPts } from "../lib/prices";
import { virtualDollars, virtualNet } from "../lib/rewards";
import { CardView, local as l } from "./CardView";
import { PracticeBattle } from "./PracticeBattle";
import { CombatLesson } from "./CombatLesson";
import "../styles/lesson.css";

type Result = ReturnType<typeof simulate>;
type Props = { onArcade: () => void; onComplete: () => void };

const callName = (direction: number) => direction > 0 ? l("Up", "Sube") : l("Down", "Baja");
const callTerm = (direction: number) => direction > 0 ? "LONG" : "SHORT";
const points = (value: bigint) => `${fmtPts(value)} pts`;

function PriceExample() {
  return <div className="lesson-chart" role="img" aria-label={l(
    "Starting at $10, the price can rise to $12 or fall to $8.",
    "Desde $10, el precio puede subir a $12 o bajar a $8.",
  )}>
    <strong><small>{l("Start", "Inicio")}</small>$10</strong>
    <svg viewBox="0 0 280 144" preserveAspectRatio="none" aria-hidden>
      <path d="M6 72H278" stroke="currentColor" strokeDasharray="5 6" opacity=".5"/>
      <path className="lesson-path" pathLength="1" d="M6 72L52 56 84 63 144 36 180 46 228 25 274 14" stroke="var(--long)"/>
      <path className="lesson-path" pathLength="1" d="M6 72L52 88 84 82 144 107 180 97 228 123 274 130" stroke="var(--short)"/>
      <circle cx="6" cy="72" r="5" fill="currentColor"/>
    </svg>
    <div>
      <strong className="pos"><small>↑ {callName(1)}</small>$12</strong>
      <strong className="neg"><small>↓ {callName(-1)}</small>$8</strong>
    </div>
  </div>;
}

function Prediction({ asset, value, choose, missing, first }: {
  asset: "SOL" | "BTC"; value: number; choose: (direction: number) => void;
  missing: boolean; first: Ref<HTMLButtonElement>;
}) {
  return <>
    <div className="lesson-picks" role="group" aria-label={l(`Prediction for ${asset}`, `Predicción para ${asset}`)}>
      {[1, -1].map(d => {
        const Icon = value === d ? Check : d > 0 ? TrendingUp : TrendingDown;
        return <button type="button" key={d} ref={d > 0 ? first : undefined}
          aria-pressed={value === d} aria-describedby={missing ? "lesson-missing" : undefined}
          onClick={() => choose(d)}>
          <Icon aria-hidden size={20}/><span>{callName(d)}{asset === "BTC" && <small>{callTerm(d)}</small>}</span>
        </button>;
      })}
    </div>
    {missing && <p id="lesson-missing" role="alert">
      {l(`Choose Up or Down for ${asset} first.`, `Primero elige Sube o Baja para ${asset}.`)}
    </p>}
  </>;
}

function BattleReview({ result }: { result: Result }) {
  const { duel, replay } = result;
  const btcIndex = replay.side.lines.findIndex(line => ASSETS[line.card.asset] === "BTC");
  const btc = replay.side.lines[btcIndex];
  const direction = btc.pick.direction;
  const other = replay.alternatives?.[btcIndex];
  const move = btc.end > btc.start ? l("BTC rose", "BTC subió")
    : btc.end < btc.start ? l("BTC fell", "BTC bajó") : l("BTC stayed flat", "BTC no cambió");
  return <div className="lesson-review">
    <div className="lesson-net">
      <b className={duel.winner === 2 ? "neg" : "pos"}>{virtualDollars(virtualNet("training", duel.winner))}</b>
      {l("Example in virtual dollars · This lesson doesn't change your total.",
        "Ejemplo en dólares virtuales · Esta lección no cambia tu acumulado.")}
    </div>
    <div className="lesson-totals">
      <div>{l("You", "Tú")}<strong>{points(duel.score_a)}</strong></div>
      <Swords aria-hidden/>
      <div>NEXUS<strong>{points(duel.score_b)}</strong></div>
    </div>
    <div className="lesson-scores" aria-label={l("Your card scores", "Puntos de tus cartas")} role="group">
      {replay.side.lines.map(({ card, pick, damage }) => <div key={card.asset}>
        {ASSETS[card.asset]} {pick.direction > 0 ? "↑" : "↓"}
        <b className={damage > 0n ? "pos" : damage < 0n ? "neg" : ""}>{points(damage)}</b>
      </div>)}
    </div>
    <p><strong>{move}</strong> (${fmtPrice(btc.start, btc.card.asset)} → ${fmtPrice(btc.end, btc.card.asset)}).{" "}
      {l("You picked", "Elegiste")} {callName(direction)} ({callTerm(direction)}): <b>{points(btc.damage)}</b>.
    </p>
    {other !== undefined && <p className="lesson-alternative">
      <strong>{l("What if you’d picked", "¿Y si hubieras elegido")} {callName(-direction)} ({callTerm(-direction)})?</strong>{" "}
      {l("BTC would have scored", "BTC habría aportado")} <b>{points(other - duel.score_a + btc.damage)}</b>.{" "}
      {l("Your total would be", "Tu total sería")} <b>{points(other)}</b>:{" "}
      {other > duel.score_b ? l("you’d have won.", "habrías ganado.")
        : other < duel.score_b ? l("NEXUS would have won.", "habría ganado NEXUS.")
        : l("a tie.", "un empate.")}
    </p>}
  </div>;
}

export function FirstBattle({ onArcade, onComplete }: Props) {
  const round = useMemo(() => scenario("lesson", 0), []);
  const [screen, setScreen] = useState<number | "playing">(1);
  const [sol, setSol] = useState(0);
  const [btc, setBtc] = useState(0);
  const [result, setResult] = useState<Result>();
  const [help, setHelp] = useState(false);
  const [missing, setMissing] = useState(false);
  const [paused, setPaused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const [firstId] = useState(() => `training:${crypto.getRandomValues(new Uint32Array(3)).join("-")}`);
  const playing = screen === "playing";
  const step = playing ? 5 : screen;
  const helion = round.pool[0];
  const hand: Hand = {
    cards: round.pool,
    deck: round.pool.map(({ asset }, card_idx) => ({ card_idx, direction: ASSETS[asset] === "BTC" ? btc : 1 })),
  };

  useEffect(() => {
    if (screen === "playing") heading.current?.closest(".arcade")?.scrollIntoView({block:"start"});
    else if (screen !== 8) window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    if (sol) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [sol]);

  function go(next: number | "playing") {
    if (next !== 6) sfx.tap();
    setHelp(false);
    setPaused(false);
    setMissing(false);
    setScreen(next);
  }
  function advance() {
    if ((step === 3 && !sol) || (step === 4 && !btc)) {
      setMissing(true);
      firstChoice.current?.focus({ preventScroll: true });
      firstChoice.current?.scrollIntoView({ block: "center" });
      return;
    }
    go(step === 5 ? "playing" : step + 1);
  }
  function choose(direction: number) {
    sfx.tap();
    setMissing(false);
    if (step === 3) setSol(direction);
    else setBtc(direction);
  }

  if (step === 7) return <CombatLesson onBack={() => go(result ? 6 : 1)} onComplete={() => {
    onComplete();
    go(8);
  }}/>;
  if (step === 8) return <PracticeBattle mode="training" id={firstId} beginner boss={5}
    opponentName="NEXUS" round={{...round, mode:"training", market:false}} hand={hand} onDone={onArcade}/>;

  const titles = [
    "", l("1 · Know your cards", "1 · Conoce tus cartas"),
    l("One price, two directions", "Un precio, dos direcciones"),
    l("Will SOL go up or down?", "¿SOL sube o baja?"),
    l("What will Bitcoin do?", "¿Qué hará Bitcoin?"),
    l("You vs. NEXUS", "Tú contra NEXUS"),
    result?.duel.winner === 1 ? l("You won!", "¡Ganaste!") : result?.duel.winner === 2
      ? l("NEXUS won", "Ganó NEXUS") : l("It’s a tie", "Empate"),
  ];
  const hints = [
    "", l("Cryptocurrencies are digital currencies. You predict how their prices change without buying any.",
      "Las criptomonedas son monedas digitales. Predices cómo cambia su precio sin comprar ninguna."),
    l("Compare the last price with the first, even if the line changes direction along the way.",
      "Compara el último precio con el primero, aunque la línea cambie de dirección en el camino."),
    l(`Try both answers. Each 0.01% change is worth one point before Helion’s ${fmtPower(helion)} multiplier.`,
      `Prueba ambas opciones. Cada cambio del 0,01 % vale un punto antes del multiplicador ${fmtPower(helion)} de Helion.`),
    l("Up (LONG) scores if BTC rises. Down (SHORT) scores if it falls. You can change your choice before starting.",
      "Sube (LONG) suma si BTC sube. Baja (SHORT) suma si baja. Puedes cambiar tu elección antes de empezar."),
    l("The three cards add up to your score. You can pause to read the cards. Opening Help pauses the battle too.",
      "Tu marcador suma los puntos de tus tres cartas. Puedes pausar para leerlas. Abrir la ayuda también pausa la batalla."),
    l("Try again to change BTC and replay the same prices. SOL, ETH and NEXUS keep their predictions.",
      "Reintenta para cambiar BTC y repetir los mismos precios. SOL, ETH y NEXUS mantienen sus predicciones."),
  ];

  return <section className="arc-panel lesson" data-step={step} data-playing={playing} aria-labelledby="lesson-title">
    <div className="lesson-nav">
      {step > 1 && <button className="btn btn--ghost" onClick={() => go(playing ? 5 : step - 1)}>
        <ArrowLeft aria-hidden/>{l("Back", "Atrás")}
      </button>}
      <b id="lesson-step">{l("Step", "Paso")} {step}/6</b>
      <progress aria-label={l("Tutorial progress", "Progreso del tutorial")} max={6} value={step}/>
      <button className="btn btn--ghost" aria-expanded={help} aria-controls="lesson-hint" onClick={() => {
        if (playing && !help) setPaused(true);
        setHelp(!help);
      }}><CircleHelp aria-hidden/>{l("Help", "Ayuda")}</button>
    </div>
    <p id="lesson-hint" hidden={!help}>{hints[step]}</p>
    <h3 id="lesson-title" aria-describedby="lesson-step" ref={heading} tabIndex={-1}>{titles[step]}</h3>

    {step === 1 && <div className="lesson-feature">
      <div className="lesson-art" aria-hidden><CardView card={helion}/></div>
      <div>
        <p>{l("Bitcoin and Solana are digital coins. Their prices go up and down.",
          "Bitcoin y Solana son monedas digitales. Sus precios suben y bajan.")}</p>
        <p>{l("You have three cards, one for each coin. Guess whether the price will go", "Tienes tres cartas, una por moneda. Adivina si cada precio va a")}{" "}
          <strong>{l("up or down.", "subir o bajar.")}</strong>{" "}
          {l("Get it right to earn points. The higher score wins.", "Si aciertas, sumas puntos. Gana quien tenga más.")}</p>
        <b className="lesson-free"><ShieldCheck aria-hidden size={20}/>{l("Practice without money or an account", "Practica sin dinero ni cuenta")}</b>
      </div>
    </div>}

    {step === 2 && <>
      <p>{l("Imagine a coin costs $10 at the start. Here are two ways it could finish.",
        "Imagina que una moneda empieza en $10. Así podría terminar.")}</p>
      <PriceExample/>
      <p>{l("Guess right to gain points. Guess wrong and lose points. No change? Zero points.",
        "Si aciertas, sumas puntos. Si fallas, restas. ¿El precio no cambió? Cero puntos.")}</p>
    </>}

    {step === 3 && <div className="lesson-feature">
      <div className="lesson-art" aria-hidden><CardView card={helion}/></div>
      <div>
        <p>{l("Helion is your Solana (SOL) card. Imagine SOL starts at $100. Will it end higher or lower?",
          "Helion es tu carta de Solana (SOL). Imagina que SOL empieza en $100. ¿Terminará más arriba o más abajo?")}</p>
        <Prediction asset="SOL" value={sol} choose={choose} missing={missing} first={firstChoice}/>
        <div ref={feedback} role="status" aria-atomic="true">
          {!!sol && <div className="lesson-feedback">
            <svg viewBox="0 0 220 32" aria-hidden>
              <path d="M0 27H220" stroke="currentColor" strokeDasharray="4 6" opacity=".4"/>
              <path className="lesson-path" pathLength="1" d="M2 27L40 21 70 24 119 14 143 16 174 7 201 9 218 2" stroke="var(--long)"/>
            </svg>
            <b className={sol > 0 ? "pos" : "neg"}>
              {sol > 0 ? l("Correct!", "¡Acertaste!") : l("Not this time", "Esta vez no")} ·{" "}
              {points(cardDamage(helion, { card_idx: 0, direction: sol }, 10000n, 10001n))}
            </b>
            <p>{l("SOL rose from $100 to $100.01.", "SOL subió de $100 a $100,01.")}{" "}
              {sol > 0 ? l("You picked Up, so you gain points.", "Elegiste Sube, así que sumas puntos.")
                : l("You picked Down, so you lose points.", "Elegiste Baja, así que pierdes puntos.")}</p>
            <span className="pos">{callName(1)} = LONG</span> · <span className="neg">{callName(-1)} = SHORT</span>
          </div>}
        </div>
      </div>
    </div>}

    {step === 4 && <>
      <p>{l("Helion (SOL) and Etherion (ETH) are set to Up. Make your prediction for Aurum, the Bitcoin bull.",
        "Helion (SOL) y Etherion (ETH) van a «Sube». Elige para Aurum, el toro de Bitcoin.")}</p>
      <div className="lesson-team">
        {hand.cards.map((card, i) => {
          const d = hand.deck[i].direction;
          return <div key={card.asset}>
            <div aria-hidden><CardView card={card} size="sm"/></div>
            <b>{ASSETS[card.asset]}</b>
            <span className={d > 0 ? "pos" : d < 0 ? "neg" : ""}>
              {d ? `${d > 0 ? "↑" : "↓"} ${callName(d)}` : l("Your call", "Tú eliges")}
            </span>
          </div>;
        })}
      </div>
      <Prediction asset="BTC" value={btc} choose={choose} missing={missing} first={firstChoice}/>
    </>}

    {screen === 5 && <div className="lesson-feature">
      <img className="lesson-rival" src="/art/nexus.webp" alt=""/>
      <div>
        <p>{l("NEXUS is your computer opponent. It also makes three predictions.",
          "NEXUS es tu rival virtual. También hace tres predicciones.")}</p>
        <p>{l("We’ll replay past prices. Cards shine when they score big. Attacks don’t add extra points.",
          "Usamos precios de otro día. Las cartas brillan al sumar muchos puntos. Los ataques no dan puntos extra.")}</p>
        <strong>{l("Most points after 15 seconds wins.", "Gana quien sume más puntos en 15 segundos.")}</strong>
      </div>
    </div>}
    {playing && <PracticeBattle mode="lesson" id="lesson" round={round} hand={hand} lessonPaused={paused}
      onDone={(_, battle) => { setResult(battle); go(6); }}/>}

    {step === 6 && result && <BattleReview result={result}/>}

    <div className="lesson-actions">
      {step === 6 && <button className="btn" onClick={() => { setBtc(0); go(4); }}>
        <RotateCcw aria-hidden/>{l("Try again", "Reintentar")}
      </button>}
      {playing ? <button className="btn btn--primary" onClick={() => { setHelp(false); setPaused(!paused); }}>
        {paused ? <><Play aria-hidden/>{l("Resume", "Reanudar")}</> : <><Pause aria-hidden/>{l("Pause", "Pausar")}</>}
      </button> : <button className="btn btn--primary" onClick={advance}>
        {step === 5 ? <><Swords aria-hidden/>{l("Start battle", "Iniciar batalla")}</>
          : step === 6 ? <>{l("Skills","Habilidades")}<ArrowRight aria-hidden/></>
          : <>{l("Continue", "Continuar")}<ArrowRight aria-hidden/></>}
      </button>}
      {step === 1 && <button className="btn btn--ghost" onClick={() => {setBtc(btc || 1);go(7);}}>
        <Swords aria-hidden/>{l("Skills","Habilidades")}
      </button>}
    </div>
  </section>;
}
