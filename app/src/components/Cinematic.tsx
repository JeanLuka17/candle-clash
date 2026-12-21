import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { attacks, BattleDirector, COMBO, comboActors, NEXUS, nextAttack, TRIPLE, VICTORY, type Shot } from "../lib/moves";
import { fmtPts, type CardLine, type scoreSide } from "../lib/prices";
import { playMove, reducedMotion } from "../lib/fx";
import { local as l } from "./CardView";
import { fighterArt, fighters } from "./FighterStage";
import { avatarUrl } from "./ProfileContext";
import { SolarMoves } from "./SolarMoves";
import { ChaosMoves } from "./ChaosMoves";
import { ExtraMoves, FusionEffect } from "./ExtraMoves";
import { useRender, Viewport } from "./Graphics";
import "../styles/cinematic.css";

export const actors = [...fighters.slice(0, COMBO), "Combos", ...fighters.slice(COMBO)];
export const palette = ["#ff783f", "#ffcb3b", "#75dfff", "#ff9838", "#adff46", "#ff365c", "#60efff",
  "#52ebff", "#a3f540", "#ffe349", "#ff8252", "#bc84ff", "#ff78ae"];
export const actorArt = (id: number) => id > COMBO ? fighterArt(id - 1) : avatarUrl(id);
const victory = (shot: Shot) => shot.asset !== COMBO && shot.variant === VICTORY;

type Team = ReturnType<typeof scoreSide>;
type Frame = {
  me: Team | null; bot: Team | null; tick: number; left: number; active: boolean;
  verified: boolean; mvp: CardLine[]; winner: number; mode: string; comeback: boolean; boss?:number;
};

export function useBattleCinema(frame: Frame) {
  const [director] = useState(() => new BattleDirector());
  const [shot, setShot] = useState<Shot>();
  const [stars, setStars] = useState([-1, -1]);
  const sawPlay = useRef(false);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    const {active, me, bot, tick, left, verified, winner, mvp, mode, comeback} = frame;
    const pvp = mode === "pvp";
    const visible = !document.hidden && !document.querySelector("dialog[open]");
    const animate = visible && !reducedMotion();
    if (active && me && bot && visible) {
      sawPlay.current = true;
      // Leave the opening explanation and the last three real seconds clear at 4×.
      const show = animate && (mode !== "lesson" || (left <= 48 && left > 18));
      const next = director.observe({teams: [me, bot], tick, left, at: performance.now(),
        tactical: !["live","pvp","lesson"].includes(mode), pvp, boss: mode === "boss"}, show);
      if (next) setShot(next.rival && frame.boss !== undefined
        ? {...next, asset:frame.boss, variant:nextAttack(frame.boss)} : next);
    } else {
      director.interrupt();
      if (shot && !victory(shot)) setShot(undefined);
    }
    if (stars.some((s,i) => s !== director.stars[i])) setStars([...director.stars]);
    if (!verified || finished) return;
    setFinished(true);
    // Never celebrate an old result on opening it, a tie, or unverified prices.
    if (!sawPlay.current || !animate || !winner || !mvp.length) return;
    const rival = winner === 2;
    if (mvp.length > 1 && !(rival && !pvp)) return;
    const asset = rival && !pvp ? frame.boss ?? NEXUS : mvp[0].card.asset;
    setShot({asset, variant: VICTORY, duration: 2500, cards: mvp, rival, comeback});
  }, [director, frame, shot, stars, finished]);
  return {shot, setShot, stars, finished};
}

function ComboMoves({ids, variant, ranks}: {ids: number[]; variant: number; ranks?:number[]}) {
  return <div className={`fusion fusion-${variant}`} style={{"--count": ids.length} as CSSProperties}>
    {ids.map((id,i) => <div className="fusion-slice" key={i}
      style={{"--aura":palette[id], "--i":i} as CSSProperties}>
      <img src={actorArt(id)} className="fighter-skin" data-rank={ranks?.[i]} alt=""/>
    </div>)}
    <div className="fusion-burst">
      {Array.from({length: 12}, (_,i) => <i key={i} style={{
        "--angle": `${i*30}deg`, "--aura": palette[ids[i%ids.length]], "--i": i%4,
      } as CSSProperties}/>)}
    </div>
    {(variant === 1 || variant === 5) && <svg viewBox="0 0 600 500" preserveAspectRatio="none">
      <path d="M270 0L355 115 271 147 349 188 275 232 326 258 232 320 314 365 270 395 359 500"/>
      <path d="M275 232L193 216 172 164 112 132M326 258L390 226 430 281 536 230"/>
    </svg>}
    {variant > TRIPLE && <FusionEffect variant={variant}/>}
  </div>;
}

type Board = { a: bigint; b: bigint; left: number; player: string; rival: string };
export function Cinematic({shot, close, board, ranks, arena=0}: {
  shot: Shot; close: () => void; board?: Board; ranks?:number[]; arena?: number;
}) {
  const {ready, flat, report} = useRender();
  const [startedAt] = useState(() => performance.now());
  const ref = useRef<HTMLDivElement>(null);
  const {asset, variant, cards, rival, duration} = shot;
  const final = victory(shot);
  const combo = asset === COMBO;
  const ids = cards.length ? cards.map(c => c.card.asset) : combo ? shot.previewPair ?? comboActors[variant] : [asset];
  const tone = palette[combo ? ids[0] : asset];
  const owner = board ? rival ? board.rival : board.player : "";
  const name = combo ? ids.map(a => actors[a]).join(" × ") : actors[asset];
  const label = final ? `${owner} · ${shot.comeback ? l("Comeback win","¡Remontada!") : l("Victory","Victoria")}` : shot.comeback ? `${owner} · ${l("Comeback","Remontada")}`
    : combo ? `${owner} · ${shot.synergy ? l("Synergy","Sinergia") : variant === TRIPLE ? l("Three hits","Tres aciertos") : "Combo"}`
    : shot.ultimate ? `${owner} · ${l("Ultimate","Definitiva")}`
    : rival ? l("Rival attack","Ataque rival") : `${owner} · ${l("On fire","En racha")}`;
  const legendary = cards.some(c => c.card.rarity === 3);
  const borrowed = combo && ids.length === 2 && !comboActors[variant].every(id => ids.includes(id));
  const text = shot.ultimate ?? shot.synergy ?? (borrowed ? l("Team combo", "Combo de equipo") : attacks[asset][variant]);
  const models = (combo ? ids : [asset]).map(n => n > COMBO ? n - 1 : n);
  const latest = useRef(close);
  latest.current = close;
  useLayoutEffect(() => {
    const from = document.querySelector(".battle-slot[data-surge=true] .battle-art")?.getBoundingClientRect();
    if (!from || !board || !ref.current) return;
    ref.current.style.setProperty("--ox", `${Math.max(0, Math.min(innerWidth, from.x + from.width/2))}px`);
    ref.current.style.setProperty("--oy", `${Math.max(0, Math.min(innerHeight, from.y + from.height/2))}px`);
  }, [shot]);
  useEffect(() => {
    const dismiss = () => latest.current();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); dismiss(); }
    };
    const timer = window.setTimeout(dismiss, duration);
    window.addEventListener("keydown", key, true);
    document.addEventListener("visibilitychange", dismiss);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("visibilitychange", dismiss);
    };
  }, [shot, duration]);
  useEffect(() => {
    return playMove(asset, variant, duration, rival);
  }, [shot, asset, variant, duration, rival]);

  return createPortal(<div ref={ref} className={`cinema${rival ? " is-rival" : ""}${legendary ? " is-legend" : ""}`}
    data-move={text} style={{"--tone":tone, "--dur":`${duration}ms`} as CSSProperties} onClick={close}>
    <div className="cine-frame">
      <div className="cine-stage" data-rank={asset < NEXUS ? ranks?.[0] : undefined} aria-hidden>
        <Viewport view={{ids:models, ranks, arena, variant, duration, rival, startedAt, synergy:!!shot.synergy}} ready={report}/>
        {!ready && <div className="cine-rays"/>}
        {flat && (combo ? <ComboMoves ids={ids} variant={variant} ranks={ranks}/> : asset > COMBO
          ? <ExtraMoves asset={asset} variant={variant} src={actorArt(asset)}/> : asset < 3
          ? <SolarMoves asset={asset} variant={variant}/> : <ChaosMoves asset={asset} variant={variant}/>)}
        {legendary && <div className="cine-gilded"/>}
      </div>
      {board && <div className="cine-score" aria-hidden>
        <span>{board.player} <b>{fmtPts(board.a)}</b></span>
        <strong>{final ? "VS" : `${board.left}s`}</strong>
        <span>{board.rival} <b>{fmtPts(board.b)}</b></span>
      </div>}
      <div className="cine-title" role="status">
        <span>{board ? label : l("Preview","Vista previa")}</span>
        {!(final && name === owner) && <strong>{name}</strong>}
        <b>{asset === 0 && final ? l(text,"Renacimiento") : text}</b>
        {cards.length > 0 && <div>{cards.map(({card,damage,pick},i) => <span key={i}>
          {final && "MVP · "}{actors[card.asset]} {pick.direction > 0 ? "↑" : "↓"} {fmtPts(damage)} pts
        </span>)}</div>}
      </div>
    </div>
    <button className="cine-skip" type="button">{l("Skip","Saltar")} ›</button>
  </div>, document.body);
}
