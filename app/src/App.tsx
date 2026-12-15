import { useCallback, useEffect, useRef, useState } from "react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { Collection } from "./components/Collection";
import { DuelBuilder } from "./components/DuelBuilder";
import { LiveDuel } from "./components/LiveDuel";
import { Onboarding } from "./components/Onboarding";
import { base, explorerTx, waitFor, type SentTx } from "./lib/chain";
import { AIRDROP_SOL, DUEL_PENDING_VRF, FAUCET_URL, MIN_SOL, NO_DUEL } from "./lib/config";
import {
  cancelPack,
  cancelPendingDuel,
  fetchArena,
  fetchBaseState,
  fetchPlayerEr,
  onboard,
  openPack,
  settleDuel,
  startDuel,
  type Arena,
  type BaseState,
  type Card,
  type Pick,
  type Player,
} from "./lib/game";
import { getPhantom, walletSigner } from "./lib/phantom";
import { clearSession, isSessionLive, loadSession, type StoredSession } from "./lib/session";

type Tab = "collection" | "duel";
type LogEntry = { id: number; text: string; tx?: SentTx; tone?: "ok" | "err" };
/** The duel being shown: kept after it resolves so the result stays visible. */
type TrackedDuel = { slot: number; requestId: bigint; chipsBefore: bigint | null };

const short = (k: PublicKey) => `${k.toBase58().slice(0, 4)}…${k.toBase58().slice(-4)}`;
const nowS = () => Math.floor(Date.now() / 1000);

/** Adds a next step to errors that mean "no devnet SOL" (e.g. Phantom on Mainnet, or a new wallet). */
const withHint = (msg: string) =>
  /no record of a prior credit|insufficient (funds|lamports)/i.test(msg)
    ? `${msg} — Te falta SOL en devnet: usa "Pedir 1 SOL de devnet" o ${FAUCET_URL}.`
    : msg;

/** Short reason for a failed airdrop (the RPC answers 429 when its limit is reached). */
const airdropReason = (e: unknown) => {
  const msg = (e as Error).message ?? String(e);
  if (/429|limit|too many/i.test(msg)) return "límite de airdrops alcanzado, prueba en un rato";
  return msg.length > 120 ? `${msg.slice(0, 120)}…` : msg;
};

export default function App() {
  const phantom = getPhantom();
  const [wallet, setWallet] = useState<PublicKey | null>(null);
  const [baseState, setBaseState] = useState<BaseState | null>(null);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [sessionLive, setSessionLive] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);
  const [arena, setArena] = useState<Arena | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("collection");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [tracked, setTracked] = useState<TrackedDuel | null>(null);
  const [airdropBusy, setAirdropBusy] = useState(false);
  const [airdropError, setAirdropError] = useState<string | null>(null);
  const [now, setNow] = useState(nowS());
  const logId = useRef(0);

  const addLog = useCallback((text: string, tx?: SentTx, tone?: LogEntry["tone"]) => {
    setLog((l) => [{ id: ++logId.current, text, tx, tone }, ...l].slice(0, 30));
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(nowS()), 1000);
    return () => clearInterval(t);
  }, []);

  // ---------------------------------------------------------------- wallet
  useEffect(() => {
    if (!phantom) return;
    phantom.connect({ onlyIfTrusted: true }).then(({ publicKey }) => setWallet(publicKey), () => {});
    phantom.on("accountChanged", (pk) => setWallet(pk ?? null));
    phantom.on("disconnect", () => setWallet(null));
    return () => phantom.removeAllListeners?.("accountChanged");
  }, [phantom]);

  const connect = async () => {
    if (!phantom) return;
    try {
      const { publicKey } = await phantom.connect();
      setWallet(publicKey);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const disconnect = async () => {
    await phantom?.disconnect();
    setWallet(null);
  };

  // ------------------------------------------------- base state + session
  const refreshBase = useCallback(async (w: PublicKey) => {
    const [state, lamports] = await Promise.all([fetchBaseState(w), base.getBalance(w, "confirmed")]);
    const s = loadSession(w);
    setBaseState(state);
    setSol(lamports / LAMPORTS_PER_SOL);
    setSession(s);
    setSessionLive(await isSessionLive(w, s));
  }, []);

  useEffect(() => {
    setBaseState(null);
    setPlayer(null);
    setSession(null);
    setSessionLive(false);
    setTracked(null);
    setSol(null);
    setAirdropError(null);
    if (wallet) refreshBase(wallet).catch((e) => setError(e.message));
  }, [wallet, refreshBase]);

  // While the wallet lacks devnet SOL, follow its balance (web faucet, another tab).
  const lowSol = sol !== null && sol < MIN_SOL;
  useEffect(() => {
    if (!wallet || !lowSol) return;
    const t = setInterval(() => {
      base.getBalance(wallet, "confirmed").then((l) => setSol(l / LAMPORTS_PER_SOL), () => {});
    }, 4000);
    return () => clearInterval(t);
  }, [wallet, lowSol]);

  const doAirdrop = async () => {
    if (!wallet) return;
    setAirdropBusy(true);
    setAirdropError(null);
    try {
      const before = await base.getBalance(wallet, "confirmed");
      const sig = await base.requestAirdrop(wallet, AIRDROP_SOL * LAMPORTS_PER_SOL);
      const t0 = Date.now();
      const after = await waitFor(
        "el airdrop",
        60,
        async () => {
          const b = await base.getBalance(wallet, "confirmed");
          return b > before ? b : null;
        },
        1000,
      );
      setSol(after / LAMPORTS_PER_SOL);
      addLog(
        `Airdrop de ${AIRDROP_SOL} SOL de devnet en ${((Date.now() - t0) / 1000).toFixed(1)} s`,
        { sig, network: "base", label: "airdrop" },
        "ok",
      );
    } catch (e) {
      setAirdropError(airdropReason(e));
    } finally {
      setAirdropBusy(false);
    }
  };

  // ------------------------------------------------------- ER state polling
  const refreshEr = useCallback(async () => {
    if (!wallet) return;
    const [p, a] = await Promise.all([fetchPlayerEr(wallet), fetchArena()]);
    setPlayer(p);
    setArena(a);
    return { p, a };
  }, [wallet]);

  const ready = !!wallet && baseState === "delegated" && sessionLive && !!session;

  useEffect(() => {
    if (!wallet || baseState !== "delegated") return;
    let stop = false;
    const tick = () => refreshEr().catch((e) => console.warn("poll", e));
    tick();
    const t = setInterval(() => !stop && tick(), 1500);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [wallet, baseState, refreshEr]);

  // A duel already running when the page loads (or started in another tab).
  useEffect(() => {
    if (player && player.active_slot !== NO_DUEL && arena && !tracked) {
      const d = arena.duels[player.active_slot];
      setTracked({ slot: player.active_slot, requestId: d.request_id, chipsBefore: null });
      setTab("duel");
    }
  }, [player, arena, tracked]);

  // ---------------------------------------------------------------- actions
  const run = async <T,>(key: string, fn: () => Promise<T>): Promise<T | null> => {
    setBusy(key);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      const msg = withHint((e as Error).message);
      setError(msg);
      addLog(msg, undefined, "err");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const enter = () =>
    run("onboard", async () => {
      if (!phantom || !wallet || !baseState) return;
      const { sent, session: s } = await onboard(walletSigner(phantom, wallet), baseState, session);
      addLog(`${sent.label}: firmado una vez`, sent, "ok");
      setSession(s);
      setSessionLive(true);
      setBaseState("delegated");
      const t0 = Date.now();
      await waitFor("que el ER clone tu jugador", 60, () => fetchPlayerEr(wallet));
      addLog(`Jugador disponible en el ER en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      await refreshEr();
      base.getBalance(wallet).then((l) => setSol(l / LAMPORTS_PER_SOL));
    });

  const doOpenPack = async (): Promise<Card[] | null> =>
    run("pack", async () => {
      if (!wallet || !session || !player) throw new Error("sin sesión");
      const before = player.card_count;
      const sent = await openPack(wallet, session);
      addLog(sent.label, sent, "ok");
      const t0 = Date.now();
      const p = await waitFor("el callback VRF del sobre", 90, async () => {
        const q = await fetchPlayerEr(wallet);
        return q && !q.pending_pack && q.card_count > before ? q : null;
      });
      addLog(`Callback VRF del sobre en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      setPlayer(p);
      return p.cards.slice(before, p.card_count);
    });

  const doCancelPack = () =>
    run("cancel-pack", async () => {
      if (!wallet || !session) return;
      addLog("Sobre reembolsado", await cancelPack(wallet, session), "ok");
      await refreshEr();
    });

  const doStartDuel = (picks: Pick[], stake: bigint) =>
    run("duel", async () => {
      if (!wallet || !session || !player) return;
      const chipsBefore = player.chips;
      const sent = await startDuel(wallet, session, picks, stake);
      addLog(sent.label, sent, "ok");
      const st = await refreshEr();
      if (!st?.p || st.p.active_slot === NO_DUEL) throw new Error("El duelo no quedó registrado");
      const slot = st.p.active_slot;
      setTracked({ slot, requestId: st.a.duels[slot].request_id, chipsBefore });
      const t0 = Date.now();
      await waitFor("el mazo del bot (VRF)", 90, async () => {
        const a = await fetchArena();
        setArena(a);
        return a.duels[slot].status !== DUEL_PENDING_VRF;
      });
      addLog(`Callback VRF del bot en ${((Date.now() - t0) / 1000).toFixed(1)} s: ¡empieza el duelo!`);
    });

  const doCancelDuel = () =>
    run("cancel-duel", async () => {
      if (!wallet || !session || !tracked) return;
      addLog("Duelo cancelado y reembolsado", await cancelPendingDuel(wallet, session, tracked.slot), "ok");
      await refreshEr();
    });

  const doSettle = () =>
    run("settle", async () => {
      if (!wallet || !session || !tracked) return;
      addLog("Duelo liquidado a mano", await settleDuel(wallet, session, tracked.slot), "ok");
      await refreshEr();
    });

  const logout = () => {
    if (wallet) clearSession(wallet);
    setSession(null);
    setSessionLive(false);
  };

  // ------------------------------------------------------------------ view
  const trackedDuel =
    tracked && arena && arena.duels[tracked.slot].request_id === tracked.requestId
      ? arena.duels[tracked.slot]
      : null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__logo" aria-hidden>
            <span />
            <span />
            <span />
          </span>
          <div>
            <h1>Candle Clash</h1>
            <span className="brand__sub">duelos de cartas con precios en vivo · MagicBlock devnet</span>
          </div>
        </div>
        <div className="topbar__right">
          {player && (
            <div className="stat-pill" title="Fichas en el Ephemeral Rollup">
              <span className="chip-icon" aria-hidden />
              {player.chips.toString()}
            </div>
          )}
          {player && (
            <div className="stat-pill muted" title="Victorias / derrotas">
              {player.wins}V · {player.losses}D
            </div>
          )}
          {ready && session && (
            <div className="stat-pill session" title={`Session key ${session.keypair.publicKey.toBase58()}`}>
              <span className="dot" /> sesión hasta{" "}
              {new Date(session.validUntil * 1000).toLocaleString("es", {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          )}
          {wallet ? (
            <button className="btn btn--ghost" onClick={disconnect} title={wallet.toBase58()}>
              {short(wallet)} · salir
            </button>
          ) : null}
        </div>
      </header>

      <main className="main">
        {error && (
          <div className="error" role="alert">
            {error}
            <button className="error__close" onClick={() => setError(null)} aria-label="Cerrar">
              ×
            </button>
          </div>
        )}

        {!phantom && (
          <section className="panel hero">
            <h2>Necesitas Phantom</h2>
            <p className="muted">
              Instala{" "}
              <a href="https://phantom.app" target="_blank" rel="noreferrer">
                Phantom
              </a>{" "}
              y actívale la red de pruebas: Ajustes → Configuración de desarrollador → Modo testnet → Solana Devnet.
              Luego recarga esta página.
            </p>
            <p className="muted small">
              En el celular, abre esta página desde el navegador integrado de la app de Phantom.
            </p>
          </section>
        )}

        {phantom && !wallet && (
          <section className="panel hero">
            <h2>Arma tu mazo. Apuesta a la vela. Gana la arena.</h2>
            <p className="muted">
              Cada carta es un activo (SOL, BTC, ETH, BONK, PEPE). Elige tres, decide LONG o SHORT y enfrenta al bot
              durante 60 segundos con precios del oracle de MagicBlock dentro del Ephemeral Rollup.
            </p>
            <p className="quickstart__time">Pruébalo en menos de 2 minutos:</p>
            <ol className="quickstart">
              <li>
                <span>
                  En Phantom, activa <strong>Modo testnet</strong> y elige <strong>Solana Devnet</strong> (Ajustes →
                  Configuración de desarrollador).
                </span>
              </li>
              <li>
                <span>
                  Conecta. Si no tienes SOL de devnet, un botón te da {AIRDROP_SOL} SOL gratis (o usa{" "}
                  <a href={FAUCET_URL} target="_blank" rel="noreferrer">
                    faucet.solana.com
                  </a>
                  ).
                </span>
              </li>
              <li>
                <span>
                  Firma <strong>una vez</strong> (jugador + sesión de 24 h). Después: abre un sobre y arma un duelo de 60
                  s, sin más ventanas de Phantom.
                </span>
              </li>
            </ol>
            <button className="btn btn--primary btn--lg" onClick={connect}>
              Conectar Phantom
            </button>
          </section>
        )}

        {wallet && baseState === null && <p className="muted center">Leyendo tu cuenta…</p>}

        {wallet && baseState !== null && !ready && (
          <Onboarding
            wallet={wallet}
            baseState={baseState}
            hasPlayerOnEr={!!player}
            solBalance={sol}
            busy={busy === "onboard"}
            airdropBusy={airdropBusy}
            airdropError={airdropError}
            onEnter={enter}
            onAirdrop={doAirdrop}
          />
        )}

        {ready && !player && <p className="muted center">Cargando tu jugador desde el ER…</p>}

        {ready && player && (
          <>
            <nav className="tabs">
              <button className={tab === "collection" ? "is-on" : ""} onClick={() => setTab("collection")}>
                Colección
              </button>
              <button className={tab === "duel" ? "is-on" : ""} onClick={() => setTab("duel")}>
                Duelo
                {player.active_slot !== NO_DUEL && <span className="tabs__live">●</span>}
              </button>
            </nav>
            {tab === "collection" && (
              <Collection
                player={player}
                busy={busy}
                now={now}
                onOpenPack={doOpenPack}
                onCancelPack={doCancelPack}
              />
            )}
            {tab === "duel" &&
              (trackedDuel ? (
                <LiveDuel
                  duel={trackedDuel}
                  now={now}
                  busy={busy}
                  chipsBefore={tracked?.chipsBefore ?? null}
                  chipsNow={player.chips}
                  onCancel={doCancelDuel}
                  onSettle={doSettle}
                  onDone={() => setTracked(null)}
                />
              ) : (
                <DuelBuilder
                  player={player}
                  botReserve={arena?.bot_reserve ?? null}
                  busy={busy}
                  onStart={doStartDuel}
                />
              ))}
          </>
        )}

        {log.length > 0 && (
          <section className="panel activity">
            <div className="panel__head">
              <h3>Actividad</h3>
              {ready && (
                <button className="btn btn--link" onClick={logout} title="Olvida la session key de este navegador">
                  olvidar sesión
                </button>
              )}
            </div>
            <ul>
              {log.map((e) => (
                <li key={e.id} className={e.tone ? `is-${e.tone}` : ""}>
                  <span>{e.text}</span>
                  {e.tx && (
                    <a href={explorerTx(e.tx.sig, e.tx.network)} target="_blank" rel="noreferrer">
                      {e.tx.network === "er" ? "ER" : "devnet"} · {e.tx.sig.slice(0, 8)}…
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
