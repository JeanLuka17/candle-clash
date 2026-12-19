import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { BookOpen, Gamepad2, Layers3, Swords, Trophy, Volume2, VolumeX } from "lucide-react";
import { isSoundOn, reducedMotion, setMusicScene, setSoundOn, sfx } from "./lib/fx";
import { MusicControl } from "./components/MusicControl";
import { Landing, WalletDialog } from "./components/Landing";
import { useDimension } from "./components/Graphics";
import { ProfileProvider, useProfile } from "./components/ProfileContext";
import type { Screen } from "./components/Arcade";
import { collect, snapshotDeck } from "./lib/progress";
import { Cashier } from "./components/Cashier";
import { Collection } from "./components/Collection";
import { DuelBuilder } from "./components/DuelBuilder";
import { Leaderboard } from "./components/Leaderboard";
import { LiveDuel } from "./components/LiveDuel";
import { Onboarding } from "./components/Onboarding";
import { Tutorial, markTourSeen, tourSeen, type TourTab } from "./components/Tutorial";
import { base, explorerTx, setBatchNotice, waitFor, type SentTx } from "./lib/chain";
import {
  AIRDROP_SOL,
  ASSETS,
  BOSS_ROUTE,
  DUEL_PENDING_VRF,
  DUEL_RESOLVED,
  DUEL_RUNNING,
  FAUCET_URL,
  MIN_SOL,
  NO_DUEL,
  SELL_PRICE_BY_RARITY,
  VRF_TIMEOUT_S,
  WINNER_VOID_PRICE,
  fmtUsdc,
} from "./lib/config";
import { getLang, numLocale, rarityName, setLang, t, type Lang } from "./lib/i18n";
import {
  cancelPack,
  cancelPendingDuel,
  cashOut,
  claimOwed,
  depositAll,
  expireDuel,
  fetchGameEr,
  fetchBaseState,
  fetchFunds,
  fetchPlayerEr,
  getTestUsdc,
  onboard,
  openPack,
  sellCard,
  settleDuel,
  startDuel,
  type Arena,
  type BaseState,
  type Card,
  type Duel,
  type Funds,
  type Pick,
  type Player,
} from "./lib/game";
import { getPhantom, isMobileBrowser, walletSigner } from "./lib/phantom";
import { clearSession, isSessionLive, loadSession, sessionUsable, type StoredSession } from "./lib/session";

type Tab = "collection" | "duel" | "rank";
const Arcade = lazy(() => import("./components/Arcade"));
const hasInvite = () => location.hash.startsWith("#clash=");
type LogEntry = { id: number; text: string; tx?: SentTx; tone?: "ok" | "err" | "warn" };
/** The duel being shown: kept after it resolves so the result stays visible. */
type TrackedDuel = { slot: number; duel: Duel };

function followDuel(previous: TrackedDuel | null, player: Player | null, arena: Arena): TrackedDuel | null {
  if (!player) return previous;
  const slot = player.active_slot;
  const active = arena.duels[slot];
  if (slot !== NO_DUEL && active?.player_a.equals(player.authority) &&
      (active.status === DUEL_PENDING_VRF || active.status === DUEL_RUNNING)) {
    return { slot, duel: active };
  }
  if (!previous || previous.duel.status === DUEL_RESOLVED) return previous;
  const result = arena.duels[previous.slot];
  return result?.request_id === previous.duel.request_id && result.player_a.equals(player.authority)
    ? { slot: previous.slot, duel: result }
    : null;
}

const short = (k: PublicKey) => `${k.toBase58().slice(0, 4)}…${k.toBase58().slice(-4)}`;
const nowS = () => Math.floor(Date.now() / 1000);

/** Adds a next step to errors that mean "no devnet SOL" (e.g. Phantom on Mainnet, or a new wallet). */
const withHint = (msg: string) =>
  /no record of a prior credit|insufficient (funds|lamports)/i.test(msg)
    ? `${msg} — ${t("err.noSolHint", { faucet: FAUCET_URL })}`
    : msg;

/** Short reason for a failed airdrop (the RPC answers 429 when its limit is reached). */
const airdropReason = (e: unknown) => {
  const msg = (e as Error).message ?? String(e);
  if (/429|limit|too many/i.test(msg)) return t("err.airdropLimit");
  return msg.length > 120 ? `${msg.slice(0, 120)}…` : msg;
};

export default function App() {
  const phantom = getPhantom();
  // Phantom's in-app browser can inject the provider a moment after the page
  // starts: look again for a few seconds before showing "You need Phantom".
  const [phantomChecks, setPhantomChecks] = useState(0);
  useEffect(() => {
    if (phantom || phantomChecks >= 10) return;
    const id = setTimeout(() => setPhantomChecks((n) => n + 1), 300);
    return () => clearTimeout(id);
  }, [phantom, phantomChecks]);
  const [wallet, setWallet] = useState<PublicKey | null>(null);
  useEffect(() => {
    if (!phantom) return;
    let pending = true;
    const changed = (key?: PublicKey | null) => {
      pending = false;
      setWallet(key ?? null);
    };
    const disconnected = () => changed(null);
    phantom.on("accountChanged", changed);
    phantom.on("disconnect", disconnected);
    phantom.connect({ onlyIfTrusted: true }).then(({publicKey}) => {
      if (pending && phantom.publicKey?.equals(publicKey)) changed(publicKey);
    }, () => {});
    return () => {
      pending = false;
      phantom.removeListener?.("accountChanged", changed);
      phantom.removeListener?.("disconnect", disconnected);
    };
  }, [phantom]);

  // Each wallet has its own state tree. Late RPC responses from the previous
  // tree cannot replace the active account's session, balances, log or duel.
  const owner = wallet?.toBase58() ?? "guest";
  return <ProfileProvider key={owner} owner={owner}>
    <Game wallet={wallet} phantom={phantom} setWallet={setWallet} />
  </ProfileProvider>;
}

function Game({wallet, phantom, setWallet}: {
  wallet: PublicKey | null;
  phantom: ReturnType<typeof getPhantom>;
  setWallet: (wallet: PublicKey | null) => void;
}) {
  const [lang, setLangState] = useState<Lang>(getLang());
  const dimension = useDimension();
  const chooseLang = (l: Lang) => {
    setLang(l);
    setLangState(l);
  };
  const [baseState, setBaseState] = useState<BaseState | null>(null);
  const [session, setSession] = useState<StoredSession | null>(null);
  const [sessionLive, setSessionLive] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);
  const [arena, setArena] = useState<Arena | null>(null);
  const [funds, setFunds] = useState<Funds | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("collection");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [tracked, setTracked] = useState<TrackedDuel | null>(null);
  const [airdropBusy, setAirdropBusy] = useState(false);
  const [airdropError, setAirdropError] = useState<string | null>(null);
  const [now, setNow] = useState(nowS());
  const [tour, setTour] = useState(false);
  const [arcade, setArcade] = useState<Screen | null>(() =>
    hasInvite() ? "pvp" : location.hash === BOSS_ROUTE ? "world" : null);
  const [join, setJoin] = useState(false);
  const [rematch, setRematch] = useState<Duel>();
  const [startTx, setStartTx] = useState<{ id: bigint; sig: string }>();
  const { update } = useProfile();
  const [showHelp, setShowHelp] = useState(() => !tourSeen());
  const [sound, setSound] = useState(isSoundOn());
  const [replaying, setReplaying] = useState(false);
  const toggleSound = () => {
    setSoundOn(!sound); // inside the click: browsers allow audio after a gesture
    setSound(!sound);
  };
  const tourTabBefore = useRef<Tab | null>(null);
  const logId = useRef(0);
  const actionId = useRef(0);
  const baseRequest = useRef(0);
  const lastErSlot = useRef(-1);
  const fundsRequest = useRef(0);
  const appliedFunds = useRef(0);

  const addLog = useCallback((text: string, tx?: SentTx, tone?: LogEntry["tone"]) => {
    setLog((l) => [{ id: ++logId.current, text, tx, tone }, ...l].slice(0, 30));
  }, []);

  // A wallet batch expired while Phantom was open: say why it asks to sign again.
  useEffect(() => {
    setBatchNotice((m) => {
      setError(m);
      addLog(m, undefined, "warn");
    });
    return () => setBatchNotice(null);
  }, [addLog]);

  useEffect(() => {
    if (!wallet) return;
    const tick = () => setNow(nowS());
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [wallet]);

  // ---------------------------------------------------------------- wallet
  const connect = async () => {
    if (!phantom) return;
    try {
      const { publicKey } = await phantom.connect();
      if (phantom.publicKey?.equals(publicKey)) setWallet(publicKey);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const disconnect = async () => {
    try {
      await phantom?.disconnect();
      if (!phantom?.publicKey) setWallet(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ------------------------------------------------- base state + session
  const refreshBase = useCallback(async (w: PublicKey) => {
    const id = ++baseRequest.current;
    const [state, lamports] = await Promise.all([fetchBaseState(w), base.getBalance(w, "confirmed")]);
    const s = loadSession(w);
    const live = await isSessionLive(w, s);
    if (id !== baseRequest.current) return;
    setBaseState(state);
    setSol(lamports / LAMPORTS_PER_SOL);
    setSession(s);
    setSessionLive(live);
  }, []);

  useEffect(() => {
    let stopped = false;
    if (wallet) refreshBase(wallet).catch((e) => { if (!stopped) setError(e.message); });
    return () => { stopped = true; };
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
        t("wait.airdrop"),
        60,
        async () => {
          const b = await base.getBalance(wallet, "confirmed");
          return b > before ? b : null;
        },
        1000,
      );
      setSol(after / LAMPORTS_PER_SOL);
      addLog(
        t("log.airdrop", { n: AIRDROP_SOL, s: ((Date.now() - t0) / 1000).toFixed(1) }),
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
    const { p, a, slot } = await fetchGameEr(wallet);
    if (slot < lastErSlot.current) return;
    lastErSlot.current = slot;
    setPlayer(p);
    setArena(a);
    setTracked(previous => followDuel(previous, p, a));
    return { p, a };
  }, [wallet]);

  const ready = !!wallet && baseState === "delegated" && sessionLive && !!session && sessionUsable(session, now);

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

  // cUSDC balances (base wallet + ER table + faucet record + vault), slower than the ER state.
  const refreshFunds = useCallback(async () => {
    if (!wallet) return null;
    const id = ++fundsRequest.current;
    const f = await fetchFunds(wallet);
    if (id < appliedFunds.current) return null;
    appliedFunds.current = id;
    setFunds(f);
    return f;
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    let stop = false;
    const tick = () => refreshFunds().catch((e) => console.warn("funds", e));
    tick();
    const t = setInterval(() => !stop && tick(), 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [wallet, refreshFunds]);

  const table = funds?.table ?? 0n;
  /** What the vault can still promise after all reserved payouts. */
  const vaultFree = funds?.vault != null && arena ? (funds.vault > arena.committed ? funds.vault - arena.committed : 0n) : null;

  // Switch only for a new duel, not every time the arena refreshes.
  const requestId = tracked?.duel.request_id;
  useEffect(() => {
    if (requestId !== undefined) setTab("duel");
  }, [requestId]);

  // Public practice and the on-chain game are mutually exclusive.
  const live = !!tracked && tracked.duel.status !== DUEL_RESOLVED;
  useEffect(() => {
    if (arcade || replaying || live || (tab === "duel" && tracked)) return;
    setMusicScene(wallet && tab === "collection" ? "collection" : wallet && tab === "duel" ? "select" : "lobby");
  }, [arcade, replaying, live, tab, !!tracked, !!wallet]);
  const exitArcade = useCallback(() => {
    if (hasInvite() || location.hash === BOSS_ROUTE) history.replaceState(null, "", location.pathname + location.search);
    setArcade(null);
    window.scrollTo(0, 0);
  }, []);
  const openArcade = (screen: Screen) => {
    if (live || busy) return;
    sfx.tap();
    setReplaying(false);
    setArcade(screen);
    window.scrollTo(0,0);
  };
  const dismissHint = useCallback(() => {
    markTourSeen();
    setShowHelp(false);
  }, []);
  useEffect(() => {
    if (player) update(p => collect(p, player.cards));
  }, [player, update]);
  useEffect(() => {
    if (live) {
      if (location.hash === BOSS_ROUTE) history.replaceState(null, "", location.pathname + location.search);
      setTour(false);
      setArcade(null);
    }
  }, [live]);
  const [inviteKey, setInviteKey] = useState(0);
  useEffect(() => {
    const handle = () => {
      if (hasInvite() && !live && !busy) {
        setTour(false);
        setJoin(false);
        setReplaying(false);
        // The same link can be re-opened after leaving its match for the hub.
        setInviteKey(n => n + 1);
        setArcade("pvp");
      }
    };
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, [live, busy]);
  const openTour = () => {
    exitArcade();
    tourTabBefore.current = tab;
    setTour(true);
  };
  const closeTour = useCallback(() => {
    setTour(false);
    // Back to where the player was, unless a duel is now on screen.
    if (tourTabBefore.current && !tracked) setTab(tourTabBefore.current);
    tourTabBefore.current = null;
  }, [tracked]);
  // Never switch away from a duel on screen: LiveDuel keeps the live state.
  const tourTab = useCallback((tb: TourTab) => {
    if (!tracked) setTab(tb);
  }, [tracked]);

  // ---------------------------------------------------------------- actions
  const run = async <T,>(key: string, fn: () => Promise<T>): Promise<T | null> => {
    // A refund can supersede a pending VRF wait. Its stale timer must not
    // overwrite the refund status or re-enable controls mid-transaction.
    const id = ++actionId.current;
    setBusy(key);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      if (id !== actionId.current) return null;
      const msg = withHint((e as Error).message);
      setError(msg);
      addLog(msg, undefined, "err");
      return null;
    } finally {
      if (id === actionId.current) setBusy(null);
    }
  };

  const enter = () =>
    run("onboard", async () => {
      if (!phantom || !wallet || !baseState) return;
      const f = funds ?? (await fetchFunds(wallet));
      const { sent, session: s } = await onboard(walletSigner(phantom, wallet), baseState, session, f).catch(
        async (e) => {
          // A later step failed: the first one (player + session) may have landed.
          await Promise.all([refreshBase(wallet), refreshFunds()]).catch(() => {});
          throw e;
        },
      );
      for (const tx of sent) addLog(t("log.signedOnce", { label: tx.label }), tx, "ok");
      setSession(s);
      setSessionLive(true);
      setBaseState("delegated");
      const t0 = Date.now();
      await waitFor(t("wait.playerOnEr"), 60, () => fetchPlayerEr(wallet));
      addLog(t("log.playerOnEr", { s: ((Date.now() - t0) / 1000).toFixed(1) }));
      await Promise.all([refreshEr(), refreshFunds()]);
      base.getBalance(wallet).then((l) => setSol(l / LAMPORTS_PER_SOL));
    });

  /** Cashier actions: the wallet signs one base transaction, then balances are re-read. */
  const cashier = (
    key: string,
    fn: (w: ReturnType<typeof walletSigner>, f: Funds) => Promise<SentTx[]>,
  ) =>
    run(key, async () => {
      if (!phantom || !wallet || !funds) throw new Error(t("err.noSession"));
      const before = funds.table ?? 0n;
      const sent = await fn(walletSigner(phantom, wallet), funds);
      for (const tx of sent) addLog(tx.label, tx, "ok");
      // The deposit reaches the game account's ER balance ~2-4 s after base confirms.
      const f = await waitFor(t("wait.tableOnEr"), 60, async () => {
        const g = await refreshFunds();
        return (g?.table ?? 0n) > before ? g : null;
      }, 1000);
      addLog(t("log.deposited", { amount: fmtUsdc(f.table ?? 0n) }), undefined, "ok");
    });

  const doFaucet = () => cashier("faucet", (w, f) => getTestUsdc(w, f));
  const doDeposit = () => cashier("deposit", (w, f) => depositAll(w, f));

  /** Whole table back to the wallet: one popup (base), the session key moves it on the ER. */
  const doCashOut = () =>
    run("cashout", async () => {
      if (!phantom || !wallet || !session || !funds) throw new Error(t("err.noSession"));
      // Whatever is still on the wallet's ER copy (an earlier cash out whose
      // withdraw failed) comes back with it.
      const amount = (funds.table ?? 0n) + funds.inTransit;
      if (amount === 0n) return;
      const before = funds.wallet ?? 0n;
      const sent = await cashOut(walletSigner(phantom, wallet), session, amount, (tx) => addLog(tx.label, tx, "ok"));
      for (const tx of sent) addLog(tx.label, tx, "ok");
      // The eSPL withdraw lands in the wallet a few seconds after base confirms.
      await waitFor(t("wait.cashOut"), 90, async () => {
        const f = await refreshFunds();
        return (f?.wallet ?? 0n) >= before + amount;
      }, 1500);
      addLog(t("log.cashedOut", { amount: fmtUsdc(amount) }), undefined, "ok");
    });

  const doClaimOwed = () =>
    run("owed", async () => {
      if (!wallet || !session) return;
      addLog(t("log.owedClaimed"), await claimOwed(wallet, session), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  // A duel voided at the start (abnormal price) leaves the stake in Player.owed:
  // bring it back once, without a click. The cashier button stays as a fallback.
  const refundTried = useRef<bigint | null>(null);
  const refundId = tracked?.duel.status === DUEL_RESOLVED && tracked.duel.winner === WINNER_VOID_PRICE
    && (player?.owed ?? 0n) > 0n ? tracked.duel.request_id : null;
  useEffect(() => {
    if (refundId === null || !ready || busy !== null || refundTried.current === refundId) return;
    refundTried.current = refundId;
    doClaimOwed();
  }, [refundId, ready, busy]);

  const doExpire = () =>
    run("expire", async () => {
      if (!wallet || !session || !tracked) return;
      addLog(t("log.duelExpired"), await expireDuel(wallet, session, tracked.slot), "ok");
      const st = await refreshEr();
      if (st?.p && st.p.owed > 0n) addLog(t("log.owedClaimed"), await claimOwed(wallet, session), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  const doOpenPack = async (): Promise<Card[] | null> =>
    run("pack", async () => {
      if (!wallet || !session || !player) throw new Error(t("err.noSession"));
      const before = player.card_count;
      const sent = await openPack(wallet, session);
      addLog(sent.label, sent, "ok");
      const t0 = Date.now();
      const opening = actionId.current;
      const p = await waitFor(t("wait.packVrf"), VRF_TIMEOUT_S, async () => {
        if (opening !== actionId.current) return { cancelled: true };
        const q = await fetchPlayerEr(wallet);
        if (q?.pending_pack && nowS() >= q.pack_requested_at + VRF_TIMEOUT_S) return { cancelled: true };
        return q && !q.pending_pack && q.card_count > before ? q : null;
      });
      if ("cancelled" in p || opening !== actionId.current) return null;
      addLog(t("log.packVrf", { s: ((Date.now() - t0) / 1000).toFixed(1) }));
      Promise.all([refreshEr(), refreshFunds()]).catch(() => {});
      return p.cards.slice(before, p.card_count);
    });

  const doCancelPack = () =>
    run("cancel-pack", async () => {
      if (!wallet || !session) return;
      addLog(t("log.packRefunded"), await cancelPack(wallet, session), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  const doStartDuel = (picks: Pick[], stake: bigint) =>
    run("duel", async () => {
      if (!wallet || !session || !player) return;
      const lastRequest = (arena?.duels ?? []).reduce(
        (max, d) => (d.player_a.equals(wallet) && d.request_id > max ? d.request_id : max), 0n);
      const sent = await startDuel(wallet, session, picks, stake);
      setRematch(undefined);
      addLog(sent.label, sent, "ok");
      // Once the initial request is visible, the regular ER poll follows
      // the callback. Leave the action lock free for a possible refund.
      await waitFor(t("wait.botVrf"), VRF_TIMEOUT_S, async () => {
        const state = await refreshEr();
        if (!state?.p) return null;
        if (state.p.active_slot === NO_DUEL) {
          // Voided in the callback (abnormal price) before any poll saw it pending.
          const slot = state.a.duels.findIndex((d) => d.player_a.equals(wallet) && d.request_id > lastRequest);
          if (slot < 0 || state.a.duels[slot].status !== DUEL_RESOLVED) return null;
          setTracked({ slot, duel: state.a.duels[slot] });
          setStartTx({ id: state.a.duels[slot].request_id, sig: sent.sig });
          return true;
        }
        const duel = state.a.duels[state.p.active_slot];
        if (!duel?.player_a.equals(wallet)) throw new Error(t("err.duelNotRegistered"));
        setStartTx({ id: duel.request_id, sig: sent.sig });
        return true;
      });
      // On a phone the live duel starts below the cUSDC panel: bring it into view.
      if (window.matchMedia("(max-width: 760px)").matches) {
        requestAnimationFrame(() => document.querySelector(".tabs")?.scrollIntoView({ behavior: reducedMotion() ? "instant" : "smooth", block: "start" }));
      }
      refreshFunds().catch(() => {});
    });

  const doCancelDuel = () =>
    run("cancel-duel", async () => {
      if (!wallet || !session || !tracked) return;
      addLog(t("log.duelCancelled"), await cancelPendingDuel(wallet, session, tracked.slot), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  const doSettle = () =>
    run("settle", async () => {
      if (!wallet || !session || !tracked) return;
      addLog(t("log.duelSettled"), await settleDuel(wallet, session, tracked.slot), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  const doSellCard = (idx: number) =>
    run("sell", async () => {
      if (!wallet || !session || !player) throw new Error(t("err.noSession"));
      const card = player.cards[idx];
      const sent = await sellCard(wallet, session, idx);
      addLog(
        t("log.sold", {
          card: `${ASSETS[card.asset]} ${rarityName(card.rarity)}`,
          amount: fmtUsdc(SELL_PRICE_BY_RARITY[card.rarity] ?? 0n),
        }),
        sent,
        "ok",
      );
      await Promise.all([refreshEr(), refreshFunds()]);
    });

  const logout = () => {
    if (wallet) clearSession(wallet);
    setSession(null);
    setSessionLive(false);
  };

  // ------------------------------------------------------------------ view
  const trackedDuel = tracked?.duel;

  return (
    <div className={`app ${wallet ? "is-connected" : replaying || arcade ? "is-replaying" : "is-home"}`}>
      <header className="topbar">
        <div className="brand">
          <img src="/mark.svg" alt="" width={44} height={44} />
          <h1 className="notranslate" translate="no">Candle <span>Clash</span></h1>
        </div>
        <div className="topbar__right">
          {player && (
            <div className="stat-pill muted" title={t("stat.record.title")}>
              {t("stat.record", { w: player.wins, l: player.losses })}
            </div>
          )}
          {ready && session && (
            <div className="stat-pill session" title={`Session key ${session.keypair.publicKey.toBase58()}`}>
              <span className="dot" /> {t("session.until")}{" "}
              {new Date(session.validUntil * 1000).toLocaleString(numLocale(), {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          )}
          <button className="tour-link" onClick={() => openArcade("lesson")} disabled={tour || live || !!busy || !!arcade} aria-label={t("tour.howTo")}>
            <BookOpen size={18} aria-hidden /><span>{t("tour.howTo")}</span>
          </button>
          <MusicControl/>
          <button
            className={`sound-toggle ${sound ? "is-on" : ""}`}
            onClick={toggleSound}
            aria-pressed={sound}
            aria-label={sound ? t("fx.mute") : t("fx.unmute")}
            title={sound ? t("fx.mute") : t("fx.unmute")}
          >
            {sound ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
          </button>
          {/* Language codes must not be machine-translated (a phone set to Spanish turned "EN" into "ES"). */}
          <div className="lang-switch notranslate" translate="no" role="group" aria-label={t("lang.switch")}>
            {(["en", "es"] as const).map((l) => (
              <button key={l} className={lang === l ? "is-on" : ""} onClick={() => chooseLang(l)} aria-pressed={lang === l}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          {wallet ? (
            <button className="btn btn--ghost" onClick={disconnect} title={wallet.toBase58()}>
              {t("wallet.logout", { addr: short(wallet) })}
            </button>
          ) : null}
        </div>
      </header>

      <main className="main">
        {wallet && !ready && !arcade && isMobileBrowser() && (
          <p className="mobile-notice" role="note">
            {t("mobile.notice")}
          </p>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            {(!wallet || baseState !== null) && <button className="error__close" onClick={() => setError(null)} aria-label={t("common.close")}>
              ×
            </button>}
          </div>
        )}

        {arcade && !live ? <Suspense fallback={<p role="status">Arcade…</p>}>
          <Arcade key={`${arcade}:${inviteKey}`} initial={arcade} wallet={wallet} onExit={exitArcade} onLesson={dismissHint}
            onConnect={() => phantom ? connect() : setJoin(true)}
            onGuide={ready && player && !tracked ? openTour : undefined}/>
        </Suspense> : <>
        {!wallet && <Landing onPlay={() => setJoin(true)} onLearn={() => openArcade("lesson")} onArcade={() => openArcade("hub")} onDuel={() => openArcade("training")}
          replaying={replaying} setReplaying={setReplaying} />}
        {wallet && !ready && !tracked && <button className="btn" disabled={!!busy} onClick={() => openArcade("hub")}>
          Arcade · {lang === "es" ? "Practicar sin saldo" : "Practice without funds"}
        </button>}

        {wallet && baseState === null && (error ?
          <button className="btn" onClick={() => run("retry", () => refreshBase(wallet))}>{lang === "es" ? "Reintentar" : "Retry"}</button> :
          <p className="muted center">{t("loading.account")}</p>)}

        {wallet && baseState !== null && !ready && (
          <Onboarding
            wallet={wallet}
            baseState={baseState}
            hasPlayerOnEr={!!player}
            funds={funds}
            now={now}
            solBalance={sol}
            busy={!!busy}
            airdropBusy={airdropBusy}
            airdropError={airdropError}
            onEnter={enter}
            onAirdrop={doAirdrop}
          />
        )}

        {ready && !player && <p className="muted center">{t("loading.player")}</p>}
        {!ready && trackedDuel && (
          <LiveDuel duel={trackedDuel} now={now} busy="renew" onDone={() => setTracked(null)}
            onCancel={doCancelDuel} onSettle={doSettle} onExpire={doExpire} />
        )}

        {ready && player && funds && (
          <Cashier
            funds={funds}
            now={now}
            busy={busy}
            inDuel={player.active_slot !== NO_DUEL}
            owed={player.owed}
            onFaucet={doFaucet}
            onDeposit={doDeposit}
            onCashOut={doCashOut}
            onClaimOwed={doClaimOwed}
          />
        )}

        {ready && player && (
          <>
            {showHelp && !tracked && <div className="training-hint">
              <button className="btn" disabled={!!busy} onClick={() => openArcade("lesson")}>
                {lang === "es" ? "¿Primera vez? Aprende jugando · sin apuestas" : "First time? Learn by playing · no stakes"}
              </button>
              <button className="btn" aria-label={t("common.close")} onClick={dismissHint}>×</button>
            </div>}
            <nav className="tabs">
              <button aria-pressed={tab === "collection"} className={tab === "collection" ? "is-on" : ""} onClick={() => {sfx.tap();setTab("collection");}} data-tour="tab-collection">
                <Layers3 size={18} />{t("tabs.collection")}
              </button>
              <button aria-pressed={tab === "duel"} className={tab === "duel" ? "is-on" : ""} onClick={() => {sfx.tap();setTab("duel");}} data-tour="tab-duel">
                <Swords size={18}/>{t("tabs.duel")}
                {player.active_slot !== NO_DUEL && <span className="tabs__live">●</span>}
              </button>
              <button aria-pressed={tab === "rank"} className={tab === "rank" ? "is-on" : ""} onClick={() => {sfx.tap();setTab("rank");}} data-tour="tab-rank">
                <Trophy size={18}/>{t("tabs.rank")}
              </button>
              <button disabled={!!busy || live} onClick={() => openArcade("hub")}><Gamepad2 size={18}/> Arcade</button>
            </nav>
            {tab === "collection" && (
              <Collection
                player={player}
                table={table}
                busy={busy}
                now={now}
                onOpenPack={doOpenPack}
                onCancelPack={doCancelPack}
                onSellCard={doSellCard}
              />
            )}
            {tab === "rank" && wallet && <Leaderboard wallet={wallet} player={player} />}
            <div hidden={tab !== "duel"}>
            {(tab === "duel" || !!trackedDuel) &&
              (trackedDuel ? (
                <LiveDuel
                  duel={trackedDuel}
                  now={now}
                  busy={busy}
                  sessionActive={ready}
                  startSig={startTx?.id === trackedDuel.request_id ? startTx.sig : undefined}
                  onRematch={() => {setRematch(trackedDuel);setTracked(null);}}
                  onCancel={doCancelDuel}
                  onSettle={doSettle}
                  onExpire={doExpire}
                  onDone={() => setTracked(null)}
                />
              ) : (<>
                <div className="training-hint">
                  <button className="btn" disabled={!!busy || live} onClick={() => openArcade("training")}>
                    <Gamepad2 size={20}/> {lang === "es" ? `Duelo ${dimension} · Usa habilidades en combate · Sin apuesta` : `${dimension} duel · Use skills in battle · No stakes`}
                  </button>
                </div>
                <DuelBuilder
                  key={player.cards.map(c => `${c.asset}:${c.rarity}`).join(",")}
                  player={player}
                  rematch={rematch && snapshotDeck(rematch.cards_a, rematch.deck_a)}
                  rematchStake={rematch?.stake}
                  table={table}
                  vaultFree={vaultFree}
                  busy={busy}
                  onStart={doStartDuel}
                />
              </>))}
            </div>
          </>
        )}

        {log.length > 0 && (
          <details className="panel activity">
            <summary>{t("activity.title")} ({log.length})</summary>
            <div className="panel__head">
              {ready && (
                <button className="btn btn--link" onClick={logout} disabled={!!busy} title={t("activity.forget.title")}>
                  {t("activity.forget")}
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
          </details>
        )}
        </>}
      </main>
      {join && <WalletDialog hasPhantom={!!phantom} onConnect={connect} onClose={() => setJoin(false)}/>}
      {tour && <Tutorial onClose={closeTour} onTab={tourTab} />}
    </div>
  );
}
