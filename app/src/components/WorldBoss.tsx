import { useEffect, useRef, useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import { Award, Check, Crown, ExternalLink, Radio, Shield, Swords, Users } from "lucide-react";
import { explorerTx, send, type SentTx } from "../lib/chain";
import { ASSETS, WORLD_BOSS_EVENT } from "../lib/config";
import { numLocale } from "../lib/i18n";
import { getPhantom, walletSigner } from "../lib/phantom";
import { fmtPrice } from "../lib/prices";
import {
  BOSS_BADGE_DAMAGE, BOSS_CAPACITY, BOSS_ROUNDS, BossStatus as S,
  bossActions, bossInstructions, pendingDamage, readBossView,
  type Boss, type BossAction, type BossView, type Contribution, type Registration,
} from "../lib/worldBoss";
import { local as l } from "./CardView";
import { FighterStage } from "./FighterStage";
import "../styles/world-boss.css";

type Props = { wallet: PublicKey | null; onConnect: () => void };
const fmt = (n: number) => n.toLocaleString(numLocale());
const short = (key: PublicKey) => `${key.toBase58().slice(0, 5)}…${key.toBase58().slice(-4)}`;

export function WorldBoss({ wallet, onConnect }: Props) {
  if (!WORLD_BOSS_EVENT) return <section className="arc-panel" aria-disabled="true">
    <h2>NEXUS</h2>
    <p role="status">{l("No verified World Boss event is available.", "No hay un evento de jefe mundial verificado.")}</p>
  </section>;
  // Disconnecting or switching accounts discards every draft and pending receipt.
  return <BossEvent key={wallet?.toBase58() ?? "watch"} event={WORLD_BOSS_EVENT} wallet={wallet} onConnect={onConnect}/>;
}

function phaseText(b: Boss, now: bigint) {
  switch (b.status) {
    case S.ready: return l("Waiting for the first round", "Esperando la primera ronda");
    case S.pending: return l("VRF is drawing three assets", "La VRF está sorteando tres activos");
    case S.open:
      if (now >= b.locksAt) return l("Locked · waiting for Hydra", "Predicciones cerradas · esperando a Hydra");
      if (b.participants >= BOSS_CAPACITY) return l("Round full", "Ronda completa");
      return l("Predictions open", "Predicciones abiertas");
    case S.running: return now >= b.end ? l("Hydra is settling", "Hydra está calculando el resultado")
      : l("Battle in progress", "Combate en curso");
    case S.settled: return l("Round complete", "Ronda resuelta");
    case S.void: return l("Void round · no XP or damage", "Ronda nula · sin XP ni daño");
    case S.defeated: return l("Victory · NEXUS defeated", "Victoria · NEXUS ha caído");
    default: return l("Event over · NEXUS escaped", "Fin del evento · NEXUS escapó");
  }
}

function Battlefield({ boss: b, now, live }: { boss: Boss; now: bigint; live: boolean }) {
  const deadline = b.status === S.open ? (now < b.locksAt ? b.locksAt : b.start) : b.status === S.running ? b.end : 0n;
  return <section className="wb-field">
    <div className="wb-hud">
      <div className="wb-line">
        <h2><Crown/> NEXUS</h2>
        <strong>{fmt(b.hp)} / {fmt(b.maxHp)} HP</strong>
      </div>
      <progress aria-label={l("Shared boss health", "Vida compartida del jefe")} max={b.maxHp} value={b.hp}/>
      <div className="wb-line">
        <span><Users size={16}/> {fmt(b.participants)} {l("in this round", "en esta ronda")}</span>
        {b.round > 0n && <b>{l("Round", "Ronda")} {String(b.round)}/{BOSS_ROUNDS} · {l("Phase", "Fase")} {b.phase}</b>}
      </div>
    </div>
    {b.locksAt > 0n
      ? <FighterStage arena={5} enemy={5} ally={b.assets[0]} active={live && b.status === S.running && b.end > now}
          winner={b.status === S.defeated ? 1 : b.status === S.escaped ? 2 : 0}
          tick={Number(b.round)} a={BigInt(b.maxHp - b.hp) * 100n} b={BigInt(b.hp) * 100n}/>
      : <img className="wb-cover" src="/art/nexus.webp" alt="NEXUS"/>}
    <div className="wb-line wb-phase">
      <strong role="status">{phaseText(b, now)}</strong>
      {live && deadline > now && <b role="timer">{String(deadline - now)} s</b>}
      {b.results[Number(b.round) - 1]?.valid && <b>−{fmt(b.roundDamage)} HP</b>}
    </div>
  </section>;
}

function Predictions({ boss: b, mine, open, canSign, commit }: {
  boss: Boss; mine: Contribution | null; open: boolean; canSign: boolean; commit: (picks: number[]) => void;
}) {
  const [draft, setDraft] = useState([0, 0, 0]);
  const signed = mine?.round === b.round;
  const picks = signed ? mine.directions : open ? draft : [];
  const rule = [
    l("Weak spot · A hit on the first asset deals double damage.", "Punto débil · El primer activo hace daño doble si aciertas."),
    l("Shield · You need two or more hits to deal damage.", "Escudo · Necesitas al menos dos aciertos para hacer daño."),
    l("Fury · Three hits double damage. Otherwise it is halved.", "Furia · Tres aciertos duplican el daño. Si no, se reduce a la mitad."),
  ];
  const valid = b.results[Number(b.round) - 1]?.valid;
  return <>
    <p className="wb-rule"><Shield size={18}/>{rule[b.attack]}</p>
    {b.assets.map((asset, i) => {
      const name = ASSETS[asset];
      return <div className="wb-asset" key={name}>
        <img src={`/art/${name.toLowerCase()}.webp`} alt=""/>
        <b>{name}</b>
        <div className="calls">
          {[1, -1].map(d => <button key={d} disabled={!open || !canSign} aria-pressed={picks[i] === d}
            aria-label={`${name} ${d === 1 ? "LONG" : "SHORT"}`}
            onClick={() => setDraft(old => old.map((v, j) => i === j ? d : v))}>
            {d === 1 ? "↑ LONG" : "↓ SHORT"}
          </button>)}
        </div>
        {(valid || b.status === S.running) && <small>
          {fmtPrice(b.startPrice[asset], asset)}
          {valid && <> → {fmtPrice(b.endPrice[asset], asset)}</>}
        </small>}
      </div>;
    })}
    {signed && <strong className="wb-confirmed"><Check size={18}/>{l("Recorded on the ER", "Registrada en el ER")}</strong>}
    {open && <>
      <small>{l("LONG for up, SHORT for down. One public, final prediction per wallet.",
        "LONG si sube, SHORT si baja. Una predicción pública e irreversible por wallet.")}</small>
      <button className="btn btn--primary" disabled={!canSign || draft.includes(0)} onClick={() => commit(draft)}>
        <Swords/>{l("Sign prediction", "Firmar predicción")}
      </button>
    </>}
  </>;
}

function Rewards({ mine }: { mine: Contribution }) {
  return <section className="wb-box">
    <h3>{l("Your contribution", "Tu contribución")}</h3>
    <div className="wb-stats">
      <span><strong>{fmt(mine.totalDamage)}</strong>{l("Damage", "Daño")}</span>
      <span><strong>{mine.roundsPlayed}</strong>{l("Rounds", "Rondas")}</span>
      <span><strong>{fmt(mine.xp)}</strong>XP</span>
    </div>
    {mine.settledRound > 0n && <small>{l("Last synced round", "Última ronda sincronizada")} #{String(mine.settledRound)}
      {" · "}{fmt(mine.lastDamage)} {l("damage", "de daño")}</small>}
    <div className="wb-medal" data-unlocked={mine.badge}>
      <Award size={36}/>
      <div><b>{l("NEXUS Breaker", "Verdugo de NEXUS")}</b>
        <small>{mine.badge ? l("Cosmetic badge earned", "Insignia cosmética obtenida")
          : l(`Badge at ${fmt(BOSS_BADGE_DAMAGE)} damage`, `Insignia al alcanzar ${fmt(BOSS_BADGE_DAMAGE)} de daño`)}</small>
      </div>
    </div>
    <small>{l("Event XP: 10 per valid round + 1 per 10 damage that round.",
      "XP del evento: 10 por ronda válida + 1 por cada 10 de daño en esa ronda.")}</small>
  </section>;
}

function Ranking({ top, wallet }: { top: Boss["top"]; wallet: PublicKey | null }) {
  return <section className="wb-box">
    <h3>{l("Top 5 · Total damage", "Top 5 · Daño total")}</h3>
    {top.map(({ authority, totalDamage }, i) => <div key={authority.toBase58()} className="wb-line wb-rank"
      data-me={wallet?.equals(authority)}>
      <span title={authority.toBase58()}>#{i + 1} · {short(authority)} {wallet?.equals(authority) && l("(you)", "(tú)")}</span>
      <b>{fmt(totalDamage)}</b>
    </div>)}
    <small>{top.length ? l("Synced contributions only", "Solo contribuciones sincronizadas")
      : l("No damage synced yet.", "Todavía no hay daño sincronizado.")}</small>
  </section>;
}

function BossEvent({ event, wallet, onConnect }: Props & { event: bigint }) {
  const [snapshot, setSnapshot] = useState<BossView & { at: number; cycle: number }>();
  const [cycle, refresh] = useState(0);
  const [offline, setOffline] = useState(false);
  const [time, setTime] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tx, setTx] = useState<SentTx>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => setTime(Date.now()), 500);
    return () => { mounted.current = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let stopped = false;
    let next: number;
    let registration: Registration | undefined;
    async function read() {
      try {
        const view = await readBossView(event, wallet, registration);
        if (stopped) return;
        // Recheck base while delegation propagates; live gameplay only reads the ER.
        registration = view.registration === "delegating" ? undefined : view.registration;
        setSnapshot(prev => prev && prev.slot > view.slot ? prev : { ...view, at: Date.now(), cycle });
        setOffline(false);
        next = window.setTimeout(read, view.boss.status === S.open ? 1100 : 2200);
      } catch {
        if (!stopped) setOffline(true);
      }
    }
    read();
    return () => { stopped = true; clearTimeout(next); };
  }, [event, wallet, cycle]);

  const retry = <button className="btn" onClick={() => { setOffline(false); refresh(n => n + 1); }}>
    {l("Retry", "Reintentar")}
  </button>;
  if (!snapshot) return <div className="arc-panel" role="status">
    {offline ? <>{l("Event unavailable or not verified on the ER.", "Evento no disponible o sin verificar en el ER.")} {retry}</>
      : l("Verifying event on MagicBlock…", "Verificando evento en MagicBlock…")}
  </div>;

  const { boss: b, contribution: mine, registration } = snapshot;
  const age = Math.max(0, time - snapshot.at);
  const live = !offline && age < 8_000 && snapshot.cycle === cycle;
  const now = snapshot.now + BigInt(Math.floor(age / 1000));
  const actions = bossActions({ ...snapshot, now }, wallet);
  const provider = getPhantom();
  const connected = !!wallet && !!provider?.publicKey?.equals(wallet) && !!provider.signTransaction;
  const canSign = live && connected && !busy;
  const finished = b.status >= S.defeated;
  const pending = mine && pendingDamage(b, mine);

  async function act(action: BossAction, directions: number[] = []) {
    if (!canSign || !wallet || !provider || !actions[action]) return;
    setBusy(true);
    setFailed(false);
    setTx(undefined);
    try {
      const fresh = await readBossView(event, wallet);
      if (!mounted.current) return;
      if (fresh.boss.round !== b.round) throw new Error("Round changed");
      const ixs = bossInstructions(fresh, wallet, action, directions);
      const sent = await send(action === "join" ? "base" : "er", [walletSigner(provider, wallet)], ixs, `World Boss · ${action}`);
      setTx(sent);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      refresh(n => n + 1);
    }
  }

  return <section className="world-boss">
    <div className="wb-line wb-info">
      <span><Radio size={16}/> MagicBlock ER · devnet · #{String(event)}</span>
      <small>{l("Shared HP · no stakes", "Vida compartida · sin apuestas")}</small>
    </div>
    {(offline || age >= 8_000) && <div className="error" role="alert">
      {l("Lost ER connection. Showing the last confirmed state.", "Sin conexión con el ER. Se muestra el último estado confirmado.")} {retry}
    </div>}
    <div className="wb-grid">
      <Battlefield boss={b} now={live ? now : snapshot.now} live={live}/>
      <section className="wb-box wb-controls">
        <h3>{l("Team attack", "Ataque en equipo")}</h3>
        {b.locksAt > 0n && b.status !== S.void
          ? <Predictions key={String(b.round)} boss={b} mine={mine} open={actions.commit} canSign={canSign}
              commit={picks => act("commit", picks)}/>
          : <p>{l("Predict three price moves together. Hydra checks the same 60 seconds for everyone. Take NEXUS down in 12 rounds.",
              "Predigan tres movimientos de precio en equipo. Hydra mide los mismos 60 segundos para todos. Derroten a NEXUS en 12 rondas.")}</p>}
        {!wallet ? <button className="btn btn--primary" disabled={!live} onClick={onConnect}>
          {l("Connect Phantom", "Conectar Phantom")}
        </button> : !connected ? <p role="alert">{l("Reconnect this wallet in Phantom.", "Vuelve a conectar esta wallet en Phantom.")}</p>
          : actions.join ? <>
            <small>{l("Register once for this event. Rent and fees use devnet SOL.",
              "Regístrate una vez por evento. Renta y comisiones en SOL de devnet.")}</small>
            <button className="btn btn--primary" disabled={!canSign} onClick={() => act("join")}>
              {l("Join with Phantom", "Unirme con Phantom")}
            </button>
          </> : registration === "delegating" ? <p role="status">{l("Waiting for delegation…", "Esperando la delegación…")}</p>
            : !mine && finished && <small>{l("No contribution from this wallet.", "Esta wallet no participó.")}</small>}
        {pending !== null && <small>{l("Pending damage", "Daño pendiente")}: {fmt(pending)} HP</small>}
        {mine && actions.sync && <button className="btn btn--primary" disabled={!canSign} onClick={() => act("sync")}>
          {l("Sync result", "Sincronizar resultado")} · #{String(mine.round)}
        </button>}
        {actions.request && <button className="btn" disabled={!canSign} onClick={() => act("request")}>
          {l("Host · Request round", "Organizador · Solicitar ronda")} {String(b.round + 1n)} · VRF
        </button>}
        {actions.expire && wallet && <button className="btn" disabled={!canSign} onClick={() => act("expire")}>
          {l("Void timed-out round", "Anular ronda vencida")}
        </button>}
        {busy && <small role="status">{l("Waiting for Phantom and confirmation…", "Esperando a Phantom y la confirmación…")}</small>}
        {failed && <small role="alert">{l("Not confirmed. Check the round, Phantom account and devnet SOL before retrying.",
          "Sin confirmar. Revisa la ronda, la cuenta de Phantom y el SOL de devnet antes de reintentar.")}</small>}
        {tx && <a href={explorerTx(tx.sig, tx.network)} target="_blank" rel="noreferrer">
          {l("View transaction", "Ver transacción")} · {tx.network === "base" ? "Devnet" : "ER"} <ExternalLink size={14}/>
        </a>}
      </section>
      <Ranking top={b.top} wallet={wallet}/>
      {mine && <Rewards mine={mine}/>}
    </div>
  </section>;
}
