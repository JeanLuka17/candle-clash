import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, ArrowUp, ArrowUpRight, Award, CalendarDays, ChevronDown, ChevronRight, Crown, Gamepad2, Layers3, Menu, Radio, Shield, Swords, Trophy, Users, Wallet, X } from "lucide-react";
import samples from "../data/replay.json";
import { ASSETS, PROGRAM_ID } from "../lib/config";
import { reducedMotion, sfx } from "../lib/fx";
import { NEXUS, type Shot } from "../lib/moves";
import { fetchPrices, fmtMove, fmtPrice, MAX_QUOTE_AGE_S, moveCbps } from "../lib/prices";
import { guardians, local as l } from "./CardView";
import { fighterArt, fighters } from "./FighterStage";
import type { LandingActions } from "./Landing";
import { CombatPreview, GuardianLab } from "./LandingCombat";
import { avatarUrl, modeName, useProfile } from "./ProfileContext";
import { Sparkline } from "./Sparkline";
import { useLandingVisibility } from "./useLandingVisibility";
import "../styles/landing-explore.css";

// The app reserves the location hash for signed invitations and event routes.
function jump(id: string) {
  const section = document.getElementById(`cc-${id}`)!;
  section.focus({preventScroll:true});
  const behavior = reducedMotion() ? "instant" : "smooth";
  if (id === "home") window.scrollTo({top:0, behavior});
  else section.scrollIntoView({behavior, block:"start"});
}

function Navigation({onConnect}: Pick<LandingActions, "onConnect">) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = [
    ["combat", l("Combat","Combate")], ["guardians", l("Guardians","Guardianes")],
    ["modes", l("Modes","Modos")], ["market", l("Market","Mercado")],
    ["progress", l("Progress","Progreso")], ["tech", "MagicBlock"], ["faq","FAQ"],
  ];
  return <nav className="lp-nav" aria-label={l("Explore Candle Clash", "Explorar Candle Clash")}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (open && e.key === "Escape") {setOpen(false); toggle.current?.focus();} }}>
    <button className="lp-up" aria-label={l("Back to top", "Volver al inicio")} onClick={() => jump("home")}><ArrowUp size={19}/></button>
    <button className="lp-menu" aria-expanded={open} aria-controls="cc-links" ref={toggle} onClick={() => setOpen(!open)}>
      {open ? <X size={19}/> : <Menu size={19}/>}{l("Explore", "Explorar")}
    </button>
    <div id="cc-links" data-open={open}>
      {links.map(([id, name]) => <button key={id} onClick={() => { setOpen(false); jump(id); }}>{name}</button>)}
    </div>
    <button className="lp-wallet" onClick={() => {setOpen(false); sfx.tap(); onConnect();}}>
      <Wallet size={17} aria-hidden/>{l("Connect", "Conectar")} · Devnet
    </button>
  </nav>;
}

function Modes({onMode}: Pick<LandingActions, "onMode">) {
  const [selected, setSelected] = useState(0);
  const modes = [
    ["training", Swords, "arena", l("Practice against NEXUS with recorded or live prices. Time your shields and counterattacks.",
      "Practica contra NEXUS con precios históricos o en vivo. Decide cuándo usar el escudo y cuándo contraatacar.")],
    ["daily", CalendarDays, "btc", l("Everyone gets the same challenge each UTC day. Can you beat your best score?",
      "El mismo reto para todos cada día UTC. ¿Puedes superar tu mejor puntuación?")],
    ["survival", Shield, "bonk", l("Face five decks in a row. With every win, the next rival brings rarer cards.",
      "Enfréntate a cinco mazos seguidos. Con cada victoria, el rival trae cartas más raras.")],
    ["draft", Layers3, "vault", l("Pick three of six random cards. Balance each card’s power against the synergies you can build.",
      "Elige tres de seis cartas al azar. Compara el poder de cada una con las sinergias que puedes formar.")],
    ["boss", Crown, "nexus", l(`Choose from ${fighters.length - NEXUS} legendary rivals. Defeat a special boss to unlock their avatar.`,
      `Elige entre ${fighters.length - NEXUS} rivales legendarios. Vence a un jefe especial para desbloquear su avatar.`)],
    ["pvp", Users, "city", l("Send a friend a signed challenge with Phantom. Both play the same historical minute, asynchronously and without powers.",
      "Firma un reto amistoso con Phantom. Ambos juegan el mismo minuto histórico por turnos y sin poderes.")],
  ] as const;
  const [mode, , image, description] = modes[selected];
  return <section className="lp-section" id="cc-modes" tabIndex={-1} aria-labelledby="cc-modes-title">
    <header className="lp-head"><h2 id="cc-modes-title">{l("Arcade modes", "Modos de Arcade")}</h2></header>
    <div className="lp-modes">
      <div className="lp-mode-picker">
        {modes.map(([key, Icon], i) => <button key={key} aria-pressed={i === selected} onClick={() => setSelected(i)}>
          <Icon size={21} aria-hidden/>{modeName(key)}<ChevronRight size={17}/>
        </button>)}
      </div>
      <div className="lp-feature">
        <img src={`/art/${image}.webp`} loading="lazy" alt=""/>
        {mode === "training" && <img src={fighterArt(NEXUS)} className="lp-opponent" loading="lazy" alt=""/>}
        <div aria-live="polite">
          <h3>{modeName(mode)}</h3>
          <p>{description}</p>
        </div>
        <button className="btn btn--primary" onClick={() => onMode(mode)}>
          {l("Enter mode", "Entrar al modo")}<ArrowRight size={18}/>
        </button>
      </div>
    </div>
    <p className="lp-note">{l("Arcade simulates wins and losses in virtual dollars. They have no cash value.",
      "Arcade simula ganancias y pérdidas en dólares virtuales sin valor real.")}</p>
  </section>;
}

const recorded = samples.slice(-30).map((row, publishTime) => ({prices:row.map(BigInt), publishTime}));

function Market({asset, select}: {asset:number; select:(id:number) => void}) {
  const [ref, visible] = useLandingVisibility();
  const [ticks, setTicks] = useState<typeof recorded>([]);
  useEffect(() => {
    if (!visible) {
      setTicks([]);
      return;
    }
    let stopped = false;
    let timer: number;
    let expiry: number;
    const refresh = async () => {
      const tick = await fetchPrices().catch(() => null);
      if (stopped) return;
      clearTimeout(expiry);
      if (tick) {
        setTicks(prev => [...prev.slice(-29), tick]);
        // Never leave an expired quote labelled "Live", even if the next RPC stalls.
        const age = Math.max(0, Date.now() - tick.publishTime * 1000);
        expiry = window.setTimeout(() => setTicks([]), MAX_QUOTE_AGE_S * 1000 - age);
      } else setTicks([]);
      timer = window.setTimeout(refresh, 5000);
    };
    void refresh();
    return () => { stopped = true; clearTimeout(timer); clearTimeout(expiry); };
  }, [visible]);
  const live = visible && ticks.length > 0;
  const data = live ? ticks : recorded;
  const first = data[0], last = data[data.length - 1];
  return <section className="lp-section market" ref={ref} id="cc-market" tabIndex={-1} aria-labelledby="market-title">
    <header className="lp-head">
      <h2 id="market-title"><Activity size={22}/>{l("Market pulse", "Pulso del mercado")}</h2>
      <span>{live ? <><Radio size={15}/>{l("Live", "En vivo")} · MagicBlock</> :
        l("Historical prices · Demo", "Precios históricos · Demo")}</span>
    </header>
    <div className="market-grid">
      {ASSETS.map((name, i) => {
        const start = first.prices[i], price = last.prices[i];
        return <button key={name} aria-pressed={asset === i} onClick={() => select(i)}>
          <img src={avatarUrl(i)} loading="lazy" alt="" width={42} height={42}/>
          <span><b>{name}</b><small>${fmtPrice(price,i)}</small></span>
          <Sparkline points={data.map(tick => ({t:tick.publishTime, p:Number(tick.prices[i])}))}
            t0={first.publishTime} t1={last.publishTime} base={Number(start)}
            tone={price > start ? "up" : price < start ? "down" : "flat"}/>
        </button>;
      })}
    </div>
    <div className="lp-reading">
      <span>{ASSETS[asset]} {first !== last && <>· {last.publishTime - first.publishTime} s · <b>{fmtMove(moveCbps(first.prices[asset],last.prices[asset]))}</b></>}</span>
      <button className="lp-link" onClick={() => jump("guardians")}>{l("Inspect", "Ver a")} {guardians[asset]}<ArrowUp size={16}/></button>
    </div>
  </section>;
}

function Progress({onMode}: Pick<LandingActions, "onMode">) {
  const {profile} = useProfile();
  return <section className="lp-section" id="cc-progress" tabIndex={-1} aria-labelledby="cc-progress-title">
    <header className="lp-head">
      <h2 id="cc-progress-title">{l("Your progress","Tu progreso")}</h2>
      <button className="lp-link" onClick={() => onMode("profile")}>{l("My profile","Mi perfil")}<ArrowRight size={17}/></button>
    </header>
    <div className="lp-progress">
      <div>
        <b className="lp-tag"><Award size={17}/>{l("Level","Nivel")} {1 + Math.floor(profile.xp / 250)}</b>
        <strong>{profile.xp % 250} / 250 XP</strong>
        <progress aria-label="XP" value={profile.xp % 250} max={250}/>
        <p>{l("Win a duel for 50 XP or complete a daily mission for 40 XP. Guest progress stays on this device.",
          "Gana un duelo para sumar 50 XP o completa una misión diaria para sumar 40 XP. Tu progreso de invitado se guarda en este dispositivo.")}</p>
      </div>
      <div>
        <b className="lp-tag"><Trophy size={16}/>{l("Boss trophies", "Trofeos de jefes")}</b>
        <strong>{profile.trophies.length} / {fighters.length - 6}</strong>
        <div className="lp-trophies">
          {fighters.slice(6).map((name,i) => <span key={name} data-won={profile.trophies.includes(i+6)}>
            <img src={avatarUrl(i+6)} loading="lazy" alt=""/>
            {profile.trophies.includes(i+6) && "★ "}{name}
          </span>)}
        </div>
      </div>
    </div>
  </section>;
}

function Technology() {
  const steps = [
    ["Ephemeral Rollup", l("Runs the player and arena accounts during play.", "Ejecuta el juego con las cuentas de jugador y arena delegadas.")],
    ["Pricing Oracle", l("Reads the five Pyth Lazer prices at the start and finish.", "Lee los cinco precios de Pyth Lazer al inicio y al cierre.")],
    ["VRF", l("Draws the cards in packs and builds the bot’s deck with verifiable randomness.",
      "Usa azar verificable para formar los sobres y el mazo del bot.")],
    ["Hydra", l("Schedules automatic settlement when the duel ends.", "Programa la liquidación automática al terminar el duelo.")],
    ["Session Keys", l("Let you play without approving every move in Phantom.", "Permiten jugar sin aprobar cada acción en Phantom.")],
    ["Ephemeral SPL", l("Moves test cUSDC between the wallet and the game table.", "Mueve cUSDC de prueba entre la wallet y la mesa de juego.")],
  ];
  return <section className="lp-section" id="cc-tech" tabIndex={-1} aria-labelledby="cc-tech-title">
    <header className="lp-head">
      <h2 id="cc-tech-title">MagicBlock</h2>
      <a className="lp-link" href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
        {l("Program on Solana Devnet", "Programa en Solana Devnet")}<ArrowUpRight size={18}/>
      </a>
    </header>
    <dl className="lp-tech">
      {steps.map(([name, detail]) => <div key={name}><dt>{name}</dt><dd>{detail}</dd></div>)}
    </dl>
  </section>;
}

function Questions() {
  const questions = [
    [l("How do I win?", "¿Cómo gano?"), l(
      "Pick three cards. LONG scores when the price rises and SHORT scores when it falls. A wrong call costs points. Each card’s power multiplies the change. The higher total wins.",
      "Elige tres cartas. LONG suma si el precio sube y SHORT si baja. Fallar resta puntos. El poder de cada carta multiplica el cambio. Gana el mayor total.")],
    [l("Do I need Phantom?", "¿Necesito Phantom?"), l(
      "You can play solo in Arcade without a wallet. Phantom is required to sign a friendly PvP challenge or to connect to Solana Devnet.",
      "Puedes jugar en solitario en Arcade sin wallet. Necesitas Phantom para firmar un reto PvP amistoso o conectarte a Solana Devnet.")],
    [l("Can I cash out Arcade dollars?", "¿Puedo retirar los dólares de Arcade?"), l(
      "No. Arcade dollars are simulated and have no cash value. Devnet is a separate test network that uses test chips (cUSDC), not real USDC.",
      "No. Los dólares de Arcade son simulados y no tienen valor real. Devnet es una red de pruebas aparte que usa fichas de prueba (cUSDC), no USDC reales.")],
    [l("Do abilities affect Devnet duels?", "¿Las habilidades afectan los duelos de Devnet?"), l(
      "No. Tactical Arcade modes let you shield cards and combine guardians. Devnet uses your locked picks and the opening and closing prices. Attack animations don’t add points.",
      "No. En los modos tácticos de Arcade puedes proteger cartas y combinar guardianes. Devnet usa tus predicciones iniciales y los precios de apertura y cierre. Las animaciones de ataque no suman puntos.")],
    [l("Can I play in 2D?", "¿Puedo jugar en 2D?"), l(
      "Yes. Select Classic in Arcade’s graphics settings. Graphics quality does not change the rules or the score.",
      "Sí. Selecciona Clásico en los ajustes gráficos de Arcade. La calidad gráfica no cambia las reglas ni el puntaje.")],
  ];
  return <section className="lp-section lp-faq" id="cc-faq" tabIndex={-1} aria-labelledby="cc-faq-title">
    <h2 id="cc-faq-title">{l("FAQ", "Preguntas frecuentes")}</h2>
    <div>{questions.map(([q,a]) => <details key={q}>
      <summary>{q}<ChevronDown size={19} aria-hidden/></summary>
      <p>{a}</p>
    </details>)}</div>
  </section>;
}

export default function LandingExplore(props: LandingActions & {
  asset:number; select:(id:number) => void; preview:(shot:Shot) => void;
}) {
  return <div className="lp">
    <Navigation onConnect={props.onConnect}/>
    <CombatPreview asset={props.asset} select={props.select} onLearn={() => props.onMode("lesson")}/>
    <GuardianLab asset={props.asset} select={props.select} preview={props.preview}/>
    <Modes onMode={props.onMode}/>
    <Market asset={props.asset} select={props.select}/>
    <Progress onMode={props.onMode}/>
    <Technology/>
    <Questions/>
    <footer className="lp-footer">
      <button translate="no" onClick={() => jump("home")}><img width={36} height={36} alt="" src="/mark.svg"/>Candle <span>Clash</span></button>
      <button className="btn btn--primary" onClick={() => props.onMode("hub")}><Gamepad2 size={18}/>{l("Open Arcade", "Abrir Arcade")}</button>
    </footer>
  </div>;
}
