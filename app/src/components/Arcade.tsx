import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronRight, Clapperboard, Copy, Crown, Eye, GraduationCap, Layers3, Radio, Shield, Swords, Target, UserRound, Users } from "lucide-react";
import type { PublicKey } from "@solana/web3.js";
import { scenario, type Hand, type Rule } from "../lib/arcade";
import { challengeId, challengeSeed, inviteInUrl, inviteLink, readChallenge, rememberReply, signChallenge, unpack, type Challenge } from "../lib/challenge";
import { ASSETS, BOSS_ROUTE, WORLD_BOSS_EVENT } from "../lib/config";
import { setMusicScene, sfx } from "../lib/fx";
import { numLocale } from "../lib/i18n";
import { getPhantom } from "../lib/phantom";
import { today } from "../lib/progress";
import { fetchPrices, toNumber } from "../lib/prices";
import { CardView, local as l } from "./CardView";
import { FirstBattle } from "./FirstBattle";
import { MarketIntel } from "./MarketIntel";
import { abilities, PracticeBattle } from "./PracticeBattle";
import { modeName, useProfile } from "./ProfileContext";
import { Profile } from "./Profile";
import { Spectator } from "./Spectator";
import { MoveGallery } from "./MoveGallery";
import { FighterSetup } from "./FighterSetup";
import { Graphics, warmUp } from "./Graphics";
import { fighters, fighterArt } from "./FighterStage";
import "../styles/arcade.css";

const WorldBoss = lazy(() => import("./WorldBoss").then(m => ({default:m.WorldBoss}))
  .catch(() => ({default: () => <p role="status">{l("Event unavailable.", "Evento no disponible.")}</p>})));
export type Screen = "hub" | "profile" | "watch" | "moves" | "world" | Rule;
type Props = {
  initial: Screen;
  wallet: PublicKey | null;
  onExit: () => void;
  onConnect: () => void;
  onLesson: () => void;
  onGuide?: () => void;
};

function heading(screen: Screen) {
  if (screen === "hub") return "Arcade";
  if (screen === "watch") return l("Spectate", "Espectador");
  if (screen === "profile") return l("My profile", "Mi perfil");
  if (screen === "moves") return l("Attack gallery", "Galería de ataques");
  if (screen === "world") return l("World Boss", "Jefe mundial");
  return modeName(screen);
}

function Modes({ open }: { open: (s: Screen) => void }) {
  const { profile } = useProfile();
  const items = [
    ["lesson", GraduationCap, "sol", l("Learn cards, skills and combat", "Aprende cartas, habilidades y combate")],
    ["training", Target, "eth", l("Pick three cards, defend and counter", "Elige tres cartas, defiende y contraataca")],
    ["daily", CalendarDays, "btc", l("Same challenge for everyone · UTC", "El mismo reto para todos · UTC")],
    ["survival", Shield, "bonk", l("Beat five increasingly rare decks", "Vence a cinco mazos cada vez más raros")],
    ["draft", Layers3, "pepe", l("Six random cards. Pick three.", "Seis cartas al azar. Elige tres.")],
    ["boss", Crown, "nexus", l("7 legendary rivals · unlock avatars", "7 rivales legendarios · desbloquea avatares")],
    ["pvp", Users, "arena", l("Challenge a friend with Phantom", "Reta a un amigo con Phantom")],
    ["watch", Eye, "city", l("Watch live matches on MagicBlock", "Mira duelos en vivo en MagicBlock")],
    ["profile", UserRound, "vault", `${profile.xp} XP · ${l("Missions and history","Misiones e historial")}`],
  ] as const;
  return <>
    <p className="arc-note">{l("Practice with recorded or live prices. No stakes or ranked wins. Spectator mode follows devnet matches.",
      "Practica con precios históricos o en vivo, sin apuestas ni victorias de ranking. El modo espectador sigue partidas de devnet.")}</p>
    <Graphics/>
    <div className="mode-grid">
      {WORLD_BOSS_EVENT !== null && <button onClick={() => open("world")}>
        <img src="/art/nexus.webp" alt=""/>
        <span><Radio/><strong>{heading("world")}</strong><small>{l("Co-op · Devnet SOL fees · No stakes",
          "Cooperativo · Comisión en SOL de devnet · Sin apuesta")}</small></span><ChevronRight/>
      </button>}
      {items.map(([mode,Icon,image,desc]) => <button key={mode} onClick={() => open(mode)}>
        <img src={`/art/${image}.webp`} alt=""/>
        <span><Icon/><strong>{heading(mode)}</strong><small>{desc}</small></span><ChevronRight/>
      </button>)}
    </div>
  </>;
}

function LinkBox({ challenge }: {challenge:Challenge}) {
  const [copied, setCopied] = useState(false);
  const url = inviteLink(challenge);
  return <div className="invite-box">
    <b>{challenge.proof ? l("Send the result link back to your rival", "Devuelve el enlace del resultado al rival")
      : l("Share this signed invitation with your rival", "Comparte esta invitación firmada con tu rival")}</b>
    <div className="arc-row">
      <input readOnly aria-label="URL" value={url} onFocus={e => e.target.select()}/>
      <button className="btn" onClick={async e => {
        const input = e.currentTarget.previousElementSibling as HTMLInputElement;
        try { await navigator.clipboard.writeText(url); setCopied(true); }
        catch { input.focus(); input.select(); }
      }}><Copy size={16}/>{copied ? l("Copied", "Copiado") : l("Copy","Copiar")}</button>
    </div>
  </div>;
}

function SignedMatch({ challenge, wallet, exit }: {challenge:Challenge; wallet:PublicKey; exit:()=>void}) {
  const [seed, setSeed] = useState<number>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    challengeSeed(challenge).then(s => {if (!stale) setSeed(s);}, () => setFailed(true));
    return () => { stale = true; };
  }, [challenge]);
  if (failed) return <p role="alert">{l("Open the link over HTTPS.", "Abre el enlace por HTTPS.")}</p>;
  if (seed === undefined) return <p>…</p>;
  const host = wallet.toBase58() === challenge.from;
  const rival = host ? challenge.to : challenge.from;
  return <>
    <small>✓ {l("Both signatures verified", "Ambas firmas verificadas")} · {rival}</small>
    <PracticeBattle mode="pvp" id={challengeId(challenge)}
      round={scenario("pvp",seed)} hand={unpack(host ? challenge.picks : challenge.reply!)}
      opponent={unpack(host ? challenge.reply! : challenge.picks)} opponentName={rival.slice(0,5)}
      onDone={exit}>
      <LinkBox challenge={challenge}/>
    </PracticeBattle>
  </>;
}

function PlayMode({ mode, wallet, onConnect, exit }: {
  mode: Exclude<Rule,"lesson">; wallet:PublicKey | null; onConnect:()=>void; exit:()=>void;
}) {
  const pvp = mode === "pvp";
  const [invitation, setInvitation] = useState(() => pvp ? readChallenge(location.hash) : null);
  const [target, setTarget] = useState("");
  const [error, setError] = useState(false);
  const [signing, setSigning] = useState(false);
  const [seed, setSeed] = useState(() => mode === "daily" ? today() : crypto.getRandomValues(new Uint32Array(1))[0]);
  const [stage, setStage] = useState(1);
  const [selection, setSelection] = useState<number[]>([]);
  const [directions,setDirections] = useState<number[]>([]);
  const [styles,setStyles] = useState<number[]>([]);
  const [boss,setBoss] = useState(5);
  const [arena,setArena] = useState(mode === "boss" ? 5 : mode === "daily" ? seed % 6 : 0);
  const [pulse,setPulse] = useState(mode==="pulse");
  const [match,setMatch] = useState<{id:string;hand:Hand; opening?:Awaited<ReturnType<typeof fetchPrices>>}>();
  const round = useMemo(() => scenario(mode,seed,stage),[mode,seed,stage]);
  const { profile, update } = useProfile();
  const [hints,setHints] = useState(() => mode==="training" && !profile.history.some(m => m.mode==="training" || m.mode==="pulse"));
  const skins = selection.map(i => styles[i] ?? round.pool[i].rarity);
  useEffect(() => {
    if (selection.length !== 3 || match || pvp) return;
    warmUp([...selection.map(i => round.pool[i].asset),
      ...mode === "boss" ? [boss] : round.bot.cards.map(c => c.asset)]);
  }, [selection, match, pvp, mode, boss, round]);
  useEffect(() => {
    if (match || invitation?.proof) return;
    setMusicScene("select");
    return () => setMusicScene("lobby");
  }, [match, invitation?.proof]);
  const dayBest = profile.dailyBest?.day === seed ? profile.dailyBest.score : undefined;
  const key = wallet?.toBase58();
  const saved = invitation && profile.replies[challengeId(invitation)];
  const cached = useMemo(() => saved ? readChallenge(saved) : null, [saved]);
  const conflict = cached && invitation && (cached.signature !== invitation.signature ||
    (!!invitation.proof && cached.proof !== invitation.proof));
  // Keep the signed offer / reply recoverable even if the mobile browser reloads.
  useEffect(() => {
    if (!invitation || conflict || (key !== invitation.from && key !== invitation.to)) return;
    if (invitation.proof && !cached) update(p => rememberReply(p, invitation));
    history.replaceState(null, "", inviteLink(cached ?? invitation));
  }, [invitation, cached, conflict, key, update]);
  if (pvp) {
    if (inviteInUrl() && location.hash !== "#clash=" && !invitation)
      return <p role="alert">{l("Invalid signature or invitation.", "Firma o invitación no válida.")}</p>;
    if (!wallet) return <div className="arc-panel">
      <h2>PvP · Phantom</h2>
      <p>{l("Sign a friendly challenge with your wallet. No tokens, transactions or account setup.",
        "Firma un reto amistoso con tu wallet. Sin saldo, transacciones ni registro.")}</p>
      <button className="btn btn--primary" onClick={() => {
        if (!inviteInUrl()) history.replaceState(null,"","#clash=");
        onConnect();
      }}>{l("Connect Phantom", "Conectar Phantom")}</button>
    </div>;
    if (invitation && key !== invitation.to && key !== invitation.from)
      return <p role="alert">{l("This invitation is for a different wallet.", "Esta invitación es para otra wallet.")}</p>;
    if (conflict) return <div className="arc-panel">
      <p role="alert">{l("This challenge already has a different signed result on this device.",
        "Este reto ya tiene otro resultado firmado en este dispositivo.")}</p>
      <button className="btn" onClick={() => setInvitation(cached)}>{l("View saved match", "Ver partida guardada")}</button>
    </div>;
    const answer = cached ?? invitation;
    if (answer?.proof) return <SignedMatch challenge={answer} wallet={wallet} exit={exit}/>;
    if (invitation && invitation.from === key) return <div className="arc-panel">
      <p>{l("Have your friend open the invitation and send back their signed result link.", "Tu amigo debe abrir la invitación y enviarte el enlace firmado del resultado.")}</p>
      <LinkBox challenge={invitation}/>
    </div>;
  }
  const reset = (advance: boolean) => {
    if (advance) { setStage(n => n+1); setArena(n => (n+1)%6); }
    setMatch(undefined);
    window.scrollTo(0,0);
  };
  if (match) return <PracticeBattle key={match.id} id={match.id} mode={match.opening ? "pulse" : mode} stage={stage}
    round={match.opening ? {...round, mode:"pulse", start:match.opening.publishTime, past:[], prices:[match.opening.prices],
      history:match.opening.prices.map((v,i) => [{t:match.opening!.publishTime,p:toNumber(v,i)}])} : round} hand={match.hand}
    arena={arena} skins={skins} beginner={hints} boss={mode === "boss" ? boss : undefined}
    onDone={won => mode === "survival" && won && stage < 5 ? reset(true) : exit()}
    onRematch={mode === "survival" ? undefined : () => {
      setHints(false);
      if (mode === "training" || mode === "boss") setSeed(crypto.getRandomValues(new Uint32Array(1))[0]);
      if (mode === "daily" && seed !== today()) {
        setSeed(today());
        setSelection([]);
        setDirections([]);
      }
      reset(false);
    }}/>;
  const start = async () => {
    if (selection.length !== 3 || signing) return;
    const hand = {
      cards:selection.map(i => round.pool[i]),
      deck:selection.map((idx,card_idx) => ({card_idx,direction:directions[idx] ?? 1})),
    };
    if (!pvp) {
      const id = `${pulse ? "pulse" : mode}:${crypto.getRandomValues(new Uint32Array(3)).join("-")}`;
      if (!pulse) { setMatch({id,hand}); return; }
      setSigning(true);
      setError(false);
      try { setMatch({id,hand,opening:await fetchPrices()}); }
      catch { setError(true); }
      finally { setSigning(false); }
      return;
    }
    if (!wallet) return;
    setError(false);
    setSigning(true);
    try {
      const signed = await signChallenge(getPhantom(),wallet,target,hand,invitation);
      setInvitation(signed);
    } catch { setError(true); }
    finally { setSigning(false); }
  };
  return <section className="arc-panel">
    <div className="arc-row">
      <h2>{l("Choose 3 cards", "Elige 3 cartas")} · {selection.length}/3</h2>
      {mode === "survival" && <b>NEXUS · {stage}/5</b>}
      {mode === "daily" && <b>{new Date(seed*86400000).toISOString().slice(0,10)} UTC
        {dayBest !== undefined && ` · ${l("Best", "Récord")} ${(dayBest/100).toLocaleString(numLocale())}`}</b>}
      {mode === "boss" && <b>VS {fighters[boss]} · {l("Legendary","Legendario")}</b>}
    </div>
    {mode === "boss" && <>
      <p>{l("Choose a rival. Defeat a special boss to earn their avatar.", "Elige un rival. Vence a un jefe especial para ganar su avatar.")}</p>
      <div className="boss-picker">{fighters.slice(5).map((name,i) =>
        <button key={name} aria-pressed={boss===i+5} onClick={() => {
          setBoss(i+5); setArena([5,2,3,0,1,4,0][i]); sfx.tap();
        }}>
          <img src={fighterArt(i+5)} alt=""/>{profile.trophies.includes(i+5) && "★ "}{name}
        </button>)}</div>
    </>}
    {mode === "training" && <div className="feed-picker">
      <button disabled={signing} aria-pressed={!pulse} onClick={() => {setPulse(false);setError(false);}}>
        {l("Recorded","Histórico")}
      </button>
      <button disabled={signing} aria-pressed={pulse} onClick={() => setPulse(true)}><Radio size={16}/> MagicBlock · {l("Live","En vivo")}</button>
      <small>{pulse ? l("60 fresh samples · local practice, no stakes", "60 muestras nuevas · práctica local sin apuesta")
        : l("60 market seconds in about 90 s · no stakes","60 segundos de mercado en unos 90 s · sin apuesta")}</small>
      <label className="guide-check"><input type="checkbox" checked={hints} disabled={signing}
        onChange={e=>setHints(e.target.checked)}/>{l("Pause for tips","Pausar para ver consejos")}</label>
    </div>}
    {pvp ? <>
      <p>{l("Asynchronous friendly. Both players sign their three picks. Both signatures select the same historical minute. No powers, no stakes.",
        "Amistoso por turnos. Ambos firman sus tres cartas. Las dos firmas seleccionan el mismo minuto histórico. Sin poderes ni apuestas.")}</p>
      {invitation ? <p>✓ {l("Invitation from", "Invitación de")} {invitation.from}</p>
        : <label>{l("Opponent’s Solana address","Dirección Solana del rival")}
          <input className="wallet-input" disabled={signing} value={target} onChange={e => setTarget(e.target.value)} maxLength={44}/>
        </label>}
    </> : <MarketIntel past={pulse ? undefined : round.past}/>}
    <p>{l("Tap a card, then choose LONG for up or SHORT for down.", "Toca una carta, luego elige LONG si sube o SHORT si baja.")}</p>
    <div className="loan-cards" data-count={round.pool.length}>
      {round.pool.map((c,i) => {
        const selected = selection.includes(i);
        const [name, effect] = abilities()[c.asset];
        return <div key={i}>
          <CardView card={c} skinRank={styles[i]} size="sm" selected={selected} disabled={signing || (!selected && selection.length >= 3)}
            onClick={() => {
              sfx.tap();
              setSelection(selected ? selection.filter(x => x !== i) : [...selection,i]);
            }}/>
          <div className="calls">{[1,-1].map(d => <button key={d} disabled={!selected || signing}
            aria-pressed={selected && (directions[i] ?? 1) === d}
            aria-label={`${ASSETS[c.asset]} ${d === 1 ? "LONG" : "SHORT"}`} onClick={() => {
              sfx.tap(); setDirections(old => { const next = old.slice(); next[i] = d; return next; });
            }}>{d === 1 ? "↑ LONG" : "↓ SHORT"}</button>)}</div>
          {!pvp && <small><b>{name}</b> · {effect}</small>}
        </div>;
      })}
    </div>
    {!pvp && selection.length === 3 && <Graphics/>}
    {!pvp && selection.length === 3 && <FighterSetup arena={arena} setArena={setArena}
      assets={selection.map(i => round.pool[i].asset)} skins={skins}
      styleCard={mode !== "training" ? undefined : (slot,rank) => setStyles(prev => {
        const next = prev.slice();
        next[selection[slot]] = rank;
        return next;
      })}/>}
    {error && <p role="alert">{pvp ? l("Could not sign. Check the address and connected Phantom account.", "No se pudo firmar. Revisa la dirección y la cuenta de Phantom.")
      : l("No fresh quotes. Retry or choose recorded prices.","Sin precios recientes. Reintenta o elige Histórico.")}</p>}
    <div className="arc-row launch-round">
      {!pvp && <small>{l("Tap a card to use a skill. At halftime you can flip a prediction for free.",
        "Toca una carta para usar una habilidad. A mitad del duelo puedes invertir una predicción gratis.")}</small>}
      <button className="btn btn--primary" disabled={selection.length !== 3 || signing || (pvp && !invitation && !target)}
        onClick={start}><Swords/>{signing ? pvp ? "Phantom…" : "MagicBlock…" : pvp ? l("Sign picks", "Firmar predicciones") : l("Start battle","A la batalla")}</button>
    </div>
  </section>;
}

export default function Arcade({initial, wallet, onExit, onConnect, onGuide, onLesson}:Props) {
  const [screen, setScreen] = useState(initial);
  const open = (s: Screen) => {
    if (s === "world" && BOSS_ROUTE) history.replaceState(null,"",BOSS_ROUTE);
    else if (location.hash === BOSS_ROUTE || (s !== "pvp" && inviteInUrl()))
      history.replaceState(null,"",location.pathname + location.search);
    window.scrollTo(0,0);
    setScreen(s);
  };
  const back = () => screen === "hub" ? onExit() : open("hub");
  return <section className="arcade">
    <header className="arc-row arc-title">
      {screen !== "lesson" && <button className="btn" onClick={back}><ArrowLeft size={16}/>{screen === "hub" ? l("Back","Volver") : "Arcade"}</button>}
      <h2>{heading(screen)}</h2>
      {screen === "hub" && <button className="btn" onClick={() => open("moves")}><Clapperboard/>{heading("moves")}</button>}
      {screen === "hub" && onGuide && <button className="btn" onClick={onGuide}>{l("Lobby guide","Guía del menú")}</button>}
      {screen !== "hub" && <button className="btn" onClick={() => {if (screen === "lesson") onLesson(); onExit();}}>
        {screen === "lesson" ? l("Exit tutorial","Salir del tutorial") : l("Exit","Salir")}
      </button>}
    </header>
    {screen === "hub" ? <Modes open={open}/> : screen === "watch" ? <Spectator/> : screen === "profile" ? <Profile/>
      : screen === "moves" ? <MoveGallery/>
      : screen === "world" ? <Suspense fallback={<p role="status">…</p>}><WorldBoss wallet={wallet} onConnect={onConnect}/></Suspense>
      : screen === "lesson" ? <FirstBattle onArcade={back} onComplete={onLesson}/>
      : <PlayMode key={screen} mode={screen} wallet={wallet} onConnect={onConnect} exit={() => open("hub")}/>}
  </section>;
}
