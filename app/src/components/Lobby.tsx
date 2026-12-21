import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, BookOpen, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, Clapperboard,
  Clock3, Coins, Crown, Eye, GraduationCap, Layers3, MonitorCog, Pause, Play, Radio, Rotate3D, Shield,
  ShieldCheck, Swords, Target, Users,
} from "lucide-react";
import { ASSETS, WORLD_BOSS_EVENT } from "../lib/config";
import { setMusicScene, sfx } from "../lib/fx";
import { today } from "../lib/progress";
import { virtualDollars } from "../lib/rewards";
import type { createPortrait } from "../three/lobby";
import type { Quality } from "../three/types";
import type { Screen } from "./Arcade";
import { guardians, local as l, skinNames } from "./CardView";
import { fighterArt } from "./FighterStage";
import { Graphics, useQuality, useSlowLoad } from "./Graphics";
import { avatarUrl, badges, modeName, useProfile } from "./ProfileContext";
import "../styles/arcade-lobby.css";

// Keep the player's place across a trip to the gallery, profile or arena.
export function useLobbySelection() {
  const [guardian, setGuardian] = useState(0);
  const [rank, setRank] = useState(0);
  const [mode, setMode] = useState(0);
  return { guardian, setGuardian, rank, setRank, mode, setMode };
}
type Selection = ReturnType<typeof useLobbySelection>;
type Open = (screen: Screen) => void;

function Player({ open }: { open: Open }) {
  const { profile } = useProfile();
  const xp = profile.xp % 250;
  const name = profile.alias.trim() || badges[profile.title] || l("Player", "Jugador");
  const level = `${l("Level", "Nivel")} ${1 + Math.floor(profile.xp / 250)}`;
  const net = virtualDollars(profile.arcadeNet);
  const label = l("Virtual net", "Neto virtual");
  return <button className="al-player" onClick={() => open("profile")}
    aria-label={`${l("My profile", "Mi perfil")} · ${name} · ${level} · ${xp} / 250 XP · ${label} ${net}`}>
    <span className="al-avatar" data-glow={profile.glow}>
      <img src={avatarUrl(profile.avatar)} alt=""/>
    </span>
    <span className="al-identity">
      <strong>{name}</strong>
      <span><b>{level}</b> {xp} / 250 XP</span>
      <span className="al-xp"><i style={{width:`${xp / 2.5}%`}}/></span>
    </span>
    <ChevronRight size={18} aria-hidden/>
    <span className="al-net"><Coins size={18} aria-hidden/>{label}
      <b className={profile.arcadeNet < 0 ? "neg" : profile.arcadeNet > 0 ? "pos" : ""}>{net}</b>
    </span>
  </button>;
}

function Missions() {
  const { profile } = useProfile();
  const [day, setDay] = useState(today);
  useEffect(() => {
    const timer = window.setTimeout(() => setDay(today()), (day + 1) * 86400000 - Date.now() + 100);
    return () => clearTimeout(timer);
  }, [day]);
  const goals = [
    l("Win using SHORT", "Gana usando SHORT"),
    l("Score with all 3 cards", "Tres cartas positivas"),
    l("Play 3 different assets", "Usa 3 activos distintos"),
    l("Come back in the last 10 s", "Remonta en los últimos 10 s"),
  ];
  const done = profile.day === day ? profile.missions : [];
  return <section className="al-missions" aria-labelledby="al-missions-title">
    <h3 id="al-missions-title"><Target aria-hidden/>{l("Daily missions", "Misiones diarias")}
      <span>{done.filter(Boolean).length}/{goals.length}</span>
    </h3>
    <ul>{goals.map((goal, i) => <li key={i} data-done={!!done[i]}>
      {done[i] ? <CheckCircle2 size={17} role="img" aria-label={l("Completed", "Completada")}/> : <i/>}
      {goal}<b>+40 XP</b>
    </li>)}</ul>
    <small><Clock3 size={14} aria-hidden/>{l("Reset at 00:00 UTC", "Reinicio a las 00:00 UTC")}</small>
  </section>;
}

function Figure({ id, rank, quality }: { id: number; rank: number; quality: Quality }) {
  const host = useRef<HTMLDivElement>(null);
  const portrait = useRef<ReturnType<typeof createPortrait>>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  // Keep the stage while the model loads; the 2D guardian stands in only in
  // Classic mode, on failure, or after a slow load.
  const slow = useSlowLoad(quality !== "2d" && !ready && !failed);
  const flat = quality === "2d" || (!ready && (failed || slow));
  const drag = useRef(0);
  useEffect(() => { portrait.current?.pause(paused); }, [paused, ready]);
  useEffect(() => () => {
    portrait.current?.dispose();
    portrait.current = undefined;
  }, []);
  useEffect(() => {
    if (quality === "2d") return;
    let stale = false;
    function fail() {
      setReady(false);
      setFailed(true);
      portrait.current?.dispose();
      portrait.current = undefined;
    }
    setReady(false);
    setFailed(false);
    void import("../three/lobby").then(async ({createPortrait, model}) => {
      if (stale) return;
      const source = await model(id);
      if (stale || !host.current) return;
      portrait.current ??= createPortrait(host.current, quality, fail);
      portrait.current.show(source, id, rank);
      setReady(!!portrait.current);
    }).catch(() => { if (!stale) fail(); });
    return () => { stale = true; };
  }, [id, rank, quality]);
  const rotate = l("Rotate guardian", "Girar guardián");
  return <>
    <div ref={host} className="al-model" data-ready={ready} aria-hidden
      onPointerDown={e => {
        if (!ready || !e.isPrimary) return;
        drag.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        portrait.current?.turn((e.clientX - drag.current) * .018);
        drag.current = e.clientX;
      }}/>
    {flat && <img key={id} className="al-flat fighter-skin" data-rank={rank} src={fighterArt(id)} alt=""/>}
    <button className="al-turn al-pause" aria-pressed={paused} aria-label={l("Pause animations", "Pausar animaciones")}
      onClick={() => setPaused(!paused)}>{paused ? <Play size={18}/> : <Pause size={18}/>}</button>
    {ready && <button className="al-turn" aria-label={rotate} title={rotate}
      onClick={() => portrait.current?.turn(Math.PI / 4)}><Rotate3D size={23}/></button>}
  </>;
}

function Guardian({ selection }: { selection: Selection }) {
  const quality = useQuality();
  const { guardian, setGuardian, rank, setRank } = selection;
  const skins = skinNames();
  const step = (delta: number) => {
    setGuardian((guardian + guardians.length + delta) % guardians.length);
    sfx.deal();
  };
  return <section className="al-guardian" aria-label={l("Lobby guardian", "Guardián de la sala")}>
    <div className="al-stage">
      <div className="al-sun" aria-hidden/>
      <div className="al-platform" aria-hidden><i/><i/></div>
      <div className="al-embers" aria-hidden>{Array.from({length:22}, (_, i) =>
        <i key={i} style={{left:`${(i * 37) % 100}%`, animationDelay:`-${i * .65}s`, animationDuration:`${3 + i % 5}s`}}/>)}</div>
      <Figure key={quality} id={guardian} rank={rank} quality={quality}/>
    </div>
    <div className="al-name">
      <button aria-label={l("Previous guardian", "Guardián anterior")} onClick={() => step(-1)}><ChevronLeft/></button>
      <h3 translate="no" aria-live="polite" aria-atomic="true">{guardians[guardian]} <span>{ASSETS[guardian]}</span></h3>
      <button aria-label={l("Next guardian", "Siguiente guardián")} onClick={() => step(1)}><ChevronRight/></button>
    </div>
    <div className="al-skins" role="group" aria-label={l("Appearance", "Apariencia")}>
      {skins.map((skin, i) => <button key={i} title={skin} aria-label={skin} aria-pressed={rank === i}
        onClick={() => { setRank(i); sfx.tap(); }}>
        <span>{rank === i && <Check size={14} strokeWidth={4}/>}</span>
      </button>)}
    </div>
  </section>;
}

function Carousel({ open, selection }: { open: Open; selection: Selection }) {
  const { mode, setMode } = selection;
  const items = [
    ["training", Swords, "sol", l("Pick 3 cards and duel NEXUS with recorded or live prices.", "Elige 3 cartas y reta a NEXUS con precios históricos o en vivo.")],
    ["daily", CalendarDays, "btc", l("Same cards and market for everyone. A new challenge at 00:00 UTC.", "Mismas cartas y mercado para todos. Nuevo reto a las 00:00 UTC.")],
    ["survival", Shield, "bonk", l("Beat 5 decks in a row. Your rival gets stronger with each win.", "Vence a 5 mazos seguidos. Tu rival se fortalece con cada victoria.")],
    ["draft", Layers3, "pepe", l("Build your team from 6 random cards. You can only keep 3.", "Arma tu equipo con 6 cartas al azar. Solo puedes quedarte con 3.")],
    ["boss", Crown, "nexus", l("Challenge 7 legendary bosses and unlock special avatars.", "Reta a 7 jefes legendarios y desbloquea avatares especiales.")],
    ["pvp", Users, "eth", l("Challenge a friend with a signed Phantom link. Play in turns.", "Reta a un amigo por turnos con un enlace firmado en Phantom.")],
  ] as const;
  const [screen, , image, description] = items[mode];
  const start = useRef(0);
  const select = (index: number) => {
    setMode((index + items.length) % items.length);
    sfx.tap();
  };
  return <section className="al-modes" aria-labelledby="al-modes-title" aria-roledescription={l("Carousel", "Carrusel")}
    onKeyDown={e => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const next = (mode + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
      select(next);
      if ((e.target as HTMLElement).closest(".al-picks"))
        e.currentTarget.querySelectorAll<HTMLButtonElement>(".al-picks button")[next].focus();
    }}>
    <header>
      <h3 id="al-modes-title">{l("Game mode", "Modo de juego")}</h3>
      <span>0{mode + 1} <i>/ 0{items.length}</i></span>
      <button aria-label={l("Previous mode", "Modo anterior")} onClick={() => select(mode - 1)}><ChevronLeft/></button>
      <button aria-label={l("Next mode", "Siguiente modo")} onClick={() => select(mode + 1)}><ChevronRight/></button>
    </header>
    <div className="al-feature" aria-live="polite" aria-atomic="true"
      onPointerDown={e => { start.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const dx = e.clientX - start.current;
        if (Math.abs(dx) > 38) select(mode + (dx < 0 ? 1 : -1));
      }}>
      <div className="al-cover" key={screen}>
        <div className="al-art" aria-hidden>
          <img src={`/art/${image}.webp`} alt=""/>
          {screen === "training" && <><img src="/art/nexus.webp" alt=""/><b>VS</b></>}
        </div>
        <h4 id="al-current-mode">{modeName(screen)}</h4>
        <p>{description}</p>
      </div>
    </div>
    <div className="al-picks">{items.map(([id, Icon], i) =>
      <button key={id} aria-label={modeName(id)} title={modeName(id)} aria-pressed={mode === i}
        onClick={() => select(i)}><Icon size={21}/></button>)}</div>
    <button className="al-play" aria-describedby="al-current-mode" onClick={() => { sfx.deal(); open(screen); }}>
      <Play fill="currentColor" aria-hidden/>{l("Play", "Jugar")}
    </button>
    <small><ShieldCheck size={16} aria-hidden/>{l("No stakes · Unranked", "Sin apuestas · Sin ranking")}</small>
    {WORLD_BOSS_EVENT !== null && <button className="al-world" onClick={() => open("world")}>
      <Radio/><span>{l("World Boss", "Jefe mundial")}
        <small>{l("Co-op · Devnet SOL fees", "Cooperativo · Comisión en SOL de devnet")}</small>
      </span><ChevronRight/>
    </button>}
  </section>;
}

export function Lobby({ selection, open, onExit, onGuide }: {
  selection: Selection; open: Open; onExit: () => void; onGuide?: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setMusicScene("lobby");
    title.current?.focus({preventScroll:true});
  }, []);
  return <section className="arc-lobby" aria-labelledby="al-title">
    <nav className="al-nav" aria-label="Arcade">
      <button className="al-back" onClick={onExit} aria-label={l("Back", "Volver")}><ArrowLeft size={21}/></button>
      <h2 id="al-title" ref={title} tabIndex={-1}>Arcade</h2>
      <button onClick={() => open("lesson")}><GraduationCap/>{l("Learn", "Aprender")}</button>
      <button onClick={() => open("moves")} aria-label={l("Attack gallery", "Galería de ataques")}><Clapperboard/>{l("Gallery", "Galería")}</button>
      <button onClick={() => open("watch")} title={l("Watch devnet matches", "Ver partidas de devnet")}><Eye/>{l("Spectate", "Espectador")}</button>
      {onGuide && <button onClick={onGuide} aria-label={l("Lobby guide", "Guía del menú")}><BookOpen/>{l("Guide", "Guía")}</button>}
      <div className="al-graphics" title={l("Graphics", "Gráficos")}>
        <MonitorCog aria-hidden/><Graphics/>
      </div>
    </nav>
    <div className="al-scene">
      <Player open={open}/>
      <Guardian selection={selection}/>
      <Carousel open={open} selection={selection}/>
      <Missions/>
    </div>
  </section>;
}
