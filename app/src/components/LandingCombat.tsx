import { useEffect, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, CirclePlay, Flame, GraduationCap, Link2, Pause, Play, RotateCcw, Zap } from "lucide-react";
import { ASSETS, DUEL_DURATION_S, fmtPower, powerBps } from "../lib/config";
import { reducedMotion } from "../lib/fx";
import { getLang } from "../lib/i18n";
import { COMBO, comboVariant, NEXUS, type Shot } from "../lib/moves";
import { cardDamage, fmtPrice, fmtPts } from "../lib/prices";
import { synergy, synergyEffect } from "../lib/synergies";
import { comboRules, effect } from "../lib/tactics";
import samples from "../data/replay.json";
import { guardians, local as l } from "./CardView";
import { palette } from "./Cinematic";
import { arenas, fighterArt, FighterStage } from "./FighterStage";
import { avatarUrl } from "./ProfileContext";
import { Sparkline } from "./Sparkline";
import { StageScenery } from "./StageScenery";
import { useLandingVisibility } from "./useLandingVisibility";

type Selection = { asset: number; select: (id: number) => void };

// A single common card against its mirror isolates the effect of direction.
// No RPC, simulated rewards or profile writes. The full demo lives in Replay.
export function CombatPreview({asset, select, onLearn}: Selection & {onLearn?: () => void}) {
  const [ref, visible] = useLandingVisibility();
  const [arena, setArena] = useState(0);
  const [direction, setDirection] = useState(1);
  const [tick, setTick] = useState(30);
  const [playback, setPlayback] = useState<"poster" | "playing" | "paused">("poster");
  const playing = playback === "playing";
  const end = tick === DUEL_DURATION_S;
  const card = {asset, rarity: 0};
  const price = samples[tick][asset];
  const start = samples[0][asset];
  const score = cardDamage({...card, power_bps: powerBps(card)}, {card_idx: 0, direction}, BigInt(start), BigInt(price));
  const skipArena = (step: number) => setArena(i => (i + step + arenas.length) % arenas.length);
  const PlaybackIcon = playing ? Pause : end ? RotateCcw : Play;

  useEffect(() => {
    if (!playing) return;
    if (!visible || end) return setPlayback("paused");
    const timer = window.setInterval(() => {
      if (document.querySelector("dialog[open], .cinema")) setPlayback("paused");
      else setTick(t => Math.min(DUEL_DURATION_S, t + 1));
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing, end, visible]);

  return <section className="lp-section" id="cc-combat" ref={ref} tabIndex={-1} aria-labelledby="cc-combat-title">
    <header className="lp-head">
      <h2 id="cc-combat-title">{l("Combat preview", "Vista previa del combate")}</h2>
      {onLearn && <button className="lp-link" onClick={onLearn}>
        <GraduationCap size={20} aria-hidden/>{l("Play tutorial", "Jugar tutorial")}
      </button>}
    </header>
    <div className="lp-battle">
      <div className="lp-field">
        <div className="lp-score">
          <span>{guardians[asset]} <strong>{fmtPts(score)}</strong></span>
          <em>VS</em>
          <span>NEXUS <strong>{fmtPts(-score)}</strong></span>
        </div>
        <div className="lp-scene">
          {visible && playback !== "poster" && !reducedMotion()
            ? <FighterStage arena={arena} ally={asset} enemy={NEXUS} tick={tick} a={score} b={-score} winner={0}
                active={playing} paused={!playing}/>
            : <>
              <StageScenery arena={arena} paused/>
              <img src={fighterArt(asset)} loading="lazy" alt=""/>
              <img src={fighterArt(NEXUS)} loading="lazy" alt=""/>
            </>}
        </div>
        <div className="lp-arenas">
          <button onClick={() => skipArena(-1)} aria-label={l("Previous arena","Arena anterior")}><ChevronLeft/></button>
          <span aria-live="polite"><small>Arena {arena + 1}/{arenas.length}</small> {arenas[arena]}</span>
          <button onClick={() => skipArena(1)} aria-label={l("Next arena","Arena siguiente")}><ChevronRight/></button>
        </div>
      </div>
      <div className="lp-controls">
        <b className="lp-tag">{l("Historical prices", "Precios históricos")} · {DUEL_DURATION_S} s</b>
        <p>{l("Try one card. Pick a direction and NEXUS takes the opposite side.",
          "Prueba una carta. Elige una dirección y NEXUS tomará la contraria.")}</p>
        <div className="lp-quote">
          <select aria-label={l("Preview card", "Carta de prueba")} value={asset} onChange={e => select(Number(e.target.value))}>
            {ASSETS.map((name,i) => <option key={name} value={i}>{name} · {fmtPower({asset:i, rarity:0})}</option>)}
          </select>
          <b>${fmtPrice(BigInt(price), asset)}</b>
        </div>
        <Sparkline points={samples.slice(0, tick + 1).map((row,t) => ({t, p:row[asset]}))}
          t0={0} t1={DUEL_DURATION_S} base={start} tone={price > start ? "up" : price < start ? "down" : "flat"}/>
        <div className="lp-time">
          <button onClick={() => {if (end) setTick(0); setPlayback(playing ? "paused" : "playing");}}
            aria-label={playing ? l("Pause preview", "Pausar vista previa") : l("Play preview", "Reproducir vista previa")}>
            <PlaybackIcon size={17} fill={end ? "none" : "currentColor"}/>
          </button>
          <input type="range" aria-label={l("Market second", "Segundo de mercado")} min={0} max={DUEL_DURATION_S}
            value={tick} onChange={e => { if (playing) setPlayback("paused"); setTick(e.target.valueAsNumber); }}/>
          <span>{tick} s</span>
        </div>
        <div className="lp-calls">
          <button aria-pressed={direction === 1} onClick={() => setDirection(1)}><ArrowUp size={18}/>LONG</button>
          <button aria-pressed={direction === -1} onClick={() => setDirection(-1)}><ArrowDown size={18}/>SHORT</button>
        </div>
      </div>
    </div>
  </section>;
}

export function GuardianLab({asset, select, preview}: Selection & {preview: (shot: Shot) => void}) {
  const es = getLang() === "es";
  const [partner, setPartner] = useState(1);
  const other = partner === asset ? (asset + 1) % ASSETS.length : partner;
  const pair = synergy(asset, other)!;
  const name = es ? pair.es : pair.en;
  const ultimate = effect("ultimate", asset);
  const [title, description] = (es ? ultimate.es : ultimate.en).split(": ");
  const play = () => preview({
    asset: COMBO, variant: comboVariant([asset, other]), cards: [], previewPair: [asset, other],
    rival: false, duration: 2000, synergy: name,
  });
  return <section className="lp-section" id="cc-guardians" tabIndex={-1} aria-labelledby="cc-guardians-title">
    <header className="lp-head">
      <h2 id="cc-guardians-title">{l("Guardians", "Guardianes")}</h2>
      <span>{l("Choose your lead guardian", "Elige a tu guardián principal")}</span>
    </header>
    <div className="lp-roster">
      {guardians.map((guardian, id) => <button key={guardian} aria-pressed={asset === id}
        style={{"--tone": palette[id]} as CSSProperties} onClick={() => select(id)} aria-label={`${guardian} · ${ASSETS[id]}`}>
        <img src={avatarUrl(id)} loading="lazy" alt=""/>
        <small>{ASSETS[id]}</small><b>{guardian}</b>
      </button>)}
    </div>
    <div className="lp-lab" style={{"--tone": palette[asset]} as CSSProperties}>
      <div className="lp-ultimate" aria-live="polite">
        <img src={fighterArt(asset)} alt="" loading="lazy"/>
        <div>
          <b className="lp-tag"><Flame size={16}/>{guardians[asset]} · {l("Ultimate", "Definitiva")}</b>
          <h3>{title}</h3>
          <p>{description}</p>
          <small>{ultimate.seconds} s · {l("Once per battle", "Un uso por combate")}</small>
        </div>
      </div>
      <div className="lp-synergy">
        <b className="lp-tag"><Link2 size={17}/>{l("Try a pairing", "Probar parejas")}</b>
        <div className="lp-partners" role="group" aria-label={l("Partner", "Pareja")}>
          {guardians.map((guardian, id) => id !== asset && <button key={guardian}
            aria-label={`${l("Pair with", "Combinar con")} ${guardian} · ${ASSETS[id]}`} aria-pressed={id === other} onClick={() => setPartner(id)}>
            <img src={avatarUrl(id)} alt="" loading="lazy"/>{ASSETS[id]}
          </button>)}
        </div>
        <div aria-live="polite">
          <h3>{name}</h3>
          <p>{synergyEffect(pair, es)}</p>
        </div>
        <div className="lp-combo">
          <small><Zap size={14} aria-hidden/>{comboRules.cost} {l("energy", "energía")} · {comboRules.seconds} s · {l("Max 2.5 pts/card", "Máx. 2,5 pts/carta")}</small>
          <button className="lp-link" onClick={play}><CirclePlay size={18}/>{l("See combo", "Ver combo")}</button>
        </div>
      </div>
    </div>
  </section>;
}
