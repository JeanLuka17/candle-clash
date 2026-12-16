import { useCallback, useEffect, useRef, useState } from "react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { Volume2, VolumeX } from "lucide-react";
import { isSoundOn, setSoundOn } from "./lib/fx";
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
  DUEL_PENDING_VRF,
  FAUCET_URL,
  MIN_SOL,
  NO_DUEL,
  SELL_PRICE_BY_RARITY,
  fmtUsdc,
} from "./lib/config";
import { getLang, numLocale, rarityName, setLang, t, tr, type Lang } from "./lib/i18n";
import {
  cancelPack,
  cancelPendingDuel,
  cashOut,
  claimOwed,
  depositAll,
  expireDuel,
  fetchArena,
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
  type Funds,
  type Pick,
  type Player,
} from "./lib/game";
import { getPhantom, isMobileBrowser, phantomBrowseLink, walletSigner } from "./lib/phantom";
import { clearSession, isSessionLive, loadSession, type StoredSession } from "./lib/session";

type Tab = "collection" | "duel" | "rank";
type LogEntry = { id: number; text: string; tx?: SentTx; tone?: "ok" | "err" | "warn" };
/** The duel being shown: kept after it resolves so the result stays visible. */
type TrackedDuel = { slot: number; requestId: bigint };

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
  const [lang, setLangState] = useState<Lang>(getLang());
  const chooseLang = (l: Lang) => {
    setLang(l);
    setLangState(l);
  };
  const [wallet, setWallet] = useState<PublicKey | null>(null);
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
  const [tour, setTour] = useState<"auto" | "manual" | null>(null);
  const [sound, setSound] = useState(isSoundOn());
  const toggleSound = () => {
    setSoundOn(!sound); // inside the click: browsers allow audio after a gesture
    setSound(!sound);
  };
  const tourTabBefore = useRef<Tab | null>(null);
  const logId = useRef(0);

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
    setFunds(null);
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

  // cUSDC balances (base wallet + ER table + faucet record + vault), slower than the ER state.
  const refreshFunds = useCallback(async () => {
    if (!wallet) return null;
    const f = await fetchFunds(wallet);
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
  /** What the vault can still promise: its balance minus 2x every running stake. */
  const vaultFree = funds?.vault != null && arena ? (funds.vault > arena.committed ? funds.vault - arena.committed : 0n) : null;

  // A duel already running when the page loads (or started in another tab).
  useEffect(() => {
    if (player && player.active_slot !== NO_DUEL && arena && !tracked) {
      const d = arena.duels[player.active_slot];
      setTracked({ slot: player.active_slot, requestId: d.request_id });
      setTab("duel");
    }
  }, [player, arena, tracked]);

  // ------------------------------------------------------------------ tour
  // First visit: once the game screen is up and nothing is happening (no
  // wallet popup in flight, no duel), show the guided tour.
  const tourIdle = ready && !!player && !!funds && busy === null && !tracked && player.active_slot === NO_DUEL;
  useEffect(() => {
    if (!tourIdle || tour || tourSeen()) return;
    const id = setTimeout(() => {
      tourTabBefore.current = tab;
      setTour("auto");
    }, 800);
    return () => clearTimeout(id);
  }, [tourIdle, tour]);

  // A duel shows up (page loaded mid-duel, another tab): get out of the way.
  useEffect(() => {
    if (tour === "auto" && (tracked || (player && player.active_slot !== NO_DUEL))) setTour(null);
  }, [tour, tracked, player]);

  const openTour = () => {
    tourTabBefore.current = tab;
    setTour("manual");
  };
  const closeTour = useCallback(() => {
    markTourSeen();
    setTour(null);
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
        const g = await fetchFunds(wallet);
        setFunds(g);
        return (g.table ?? 0n) > before ? g : null;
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
        const f = await fetchFunds(wallet);
        setFunds(f);
        return (f.wallet ?? 0n) >= before + amount;
      }, 1500);
      addLog(t("log.cashedOut", { amount: fmtUsdc(amount) }), undefined, "ok");
    });

  const doClaimOwed = () =>
    run("owed", async () => {
      if (!wallet || !session) return;
      addLog(t("log.owedClaimed"), await claimOwed(wallet, session), "ok");
      await Promise.all([refreshEr(), refreshFunds()]);
    });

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
      const p = await waitFor(t("wait.packVrf"), 90, async () => {
        const q = await fetchPlayerEr(wallet);
        return q && !q.pending_pack && q.card_count > before ? q : null;
      });
      addLog(t("log.packVrf", { s: ((Date.now() - t0) / 1000).toFixed(1) }));
      setPlayer(p);
      refreshFunds().catch(() => {});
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
      const sent = await startDuel(wallet, session, picks, stake);
      addLog(sent.label, sent, "ok");
      const st = await refreshEr();
      if (!st?.p || st.p.active_slot === NO_DUEL) throw new Error(t("err.duelNotRegistered"));
      const slot = st.p.active_slot;
      setTracked({ slot, requestId: st.a.duels[slot].request_id });
      // On a phone the live duel starts below the cUSDC panel: bring it into view.
      if (window.matchMedia("(max-width: 760px)").matches) {
        requestAnimationFrame(() => document.querySelector(".tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
      refreshFunds().catch(() => {});
      const t0 = Date.now();
      await waitFor(t("wait.botVrf"), 90, async () => {
        const a = await fetchArena();
        setArena(a);
        return a.duels[slot].status !== DUEL_PENDING_VRF;
      });
      addLog(t("log.botVrf", { s: ((Date.now() - t0) / 1000).toFixed(1) }));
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
            <h1 className="notranslate" translate="no">Candle Clash</h1>
            <span className="brand__sub">{t("brand.sub")}</span>
          </div>
        </div>
        <div className="topbar__right">
          {funds && (funds.table !== null || funds.wallet !== null) && (
            <div className="stat-pill" title={t("stat.funds.title")} data-tour="pill">
              <span className="chip-icon" aria-hidden />
              {funds.table !== null && (
                <span>
                  <span className="stat-pill__label">{t("stat.table")}</span> {fmtUsdc(table)}
                </span>
              )}
              {funds.table !== null && funds.wallet !== null && <span className="stat-pill__sep">·</span>}
              {funds.wallet !== null && (
                <span>
                  <span className="stat-pill__label">{t("stat.wallet")}</span> {fmtUsdc(funds.wallet)}
                </span>
              )}{" "}
              cUSDC
            </div>
          )}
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
          <button
            className={`sound-toggle ${sound ? "is-on" : ""}`}
            onClick={toggleSound}
            aria-pressed={sound}
            aria-label={sound ? t("fx.mute") : t("fx.unmute")}
            title={sound ? t("fx.mute") : t("fx.unmute")}
          >
            {sound ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
          </button>
          <button className="btn btn--link tour-link" onClick={openTour} disabled={!!tour}>
            {t("tour.howTo")}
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
        {isMobileBrowser() && (
          <p className="mobile-notice" role="note">
            {t("mobile.notice")}
          </p>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            <button className="error__close" onClick={() => setError(null)} aria-label={t("common.close")}>
              ×
            </button>
          </div>
        )}

        {!phantom && isMobileBrowser() && (
          <section className="panel hero">
            <h2>{t("noPhantom.titleMobile")}</h2>
            <p className="muted">{t("noPhantom.bodyMobile")}</p>
            <a className="btn btn--primary btn--lg" href={phantomBrowseLink(window.location.href)}>
              {t("noPhantom.open")}
            </a>
          </section>
        )}

        {!phantom && !isMobileBrowser() && (
          <section className="panel hero">
            <h2>{t("noPhantom.title")}</h2>
            <p className="muted">
              {tr("noPhantom.body", {
                phantom: (
                  <a href="https://phantom.app" target="_blank" rel="noreferrer">
                    Phantom
                  </a>
                ),
              })}
            </p>
            <p className="muted small">
              {tr("noPhantom.otherDevice", {
                link: <a href={phantomBrowseLink(window.location.href)}>{t("noPhantom.open")}</a>,
              })}
            </p>
          </section>
        )}

        {phantom && !wallet && (
          <section className="panel hero">
            <h2>{t("hero.title")}</h2>
            <p className="muted">{t("hero.body")}</p>
            <p className="quickstart__time">{t("quick.title")}</p>
            <ol className="quickstart">
              <li>
                <span>{tr("quick.1")}</span>
              </li>
              <li>
                <span>
                  {tr("quick.2", {
                    n: AIRDROP_SOL,
                    faucet: (
                      <a href={FAUCET_URL} target="_blank" rel="noreferrer">
                        faucet.solana.com
                      </a>
                    ),
                  })}
                </span>
              </li>
              <li>
                <span>{tr("quick.3")}</span>
              </li>
            </ol>
            <button className="btn btn--primary btn--lg" onClick={connect}>
              {t("hero.connect")}
            </button>
          </section>
        )}

        {wallet && baseState === null && <p className="muted center">{t("loading.account")}</p>}

        {wallet && baseState !== null && !ready && (
          <Onboarding
            wallet={wallet}
            baseState={baseState}
            hasPlayerOnEr={!!player}
            funds={funds}
            now={now}
            solBalance={sol}
            busy={busy === "onboard"}
            airdropBusy={airdropBusy}
            airdropError={airdropError}
            onEnter={enter}
            onAirdrop={doAirdrop}
          />
        )}

        {ready && !player && <p className="muted center">{t("loading.player")}</p>}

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
            <nav className="tabs">
              <button className={tab === "collection" ? "is-on" : ""} onClick={() => setTab("collection")} data-tour="tab-collection">
                {t("tabs.collection")}
              </button>
              <button className={tab === "duel" ? "is-on" : ""} onClick={() => setTab("duel")} data-tour="tab-duel">
                {t("tabs.duel")}
                {player.active_slot !== NO_DUEL && <span className="tabs__live">●</span>}
              </button>
              <button className={tab === "rank" ? "is-on" : ""} onClick={() => setTab("rank")} data-tour="tab-rank">
                {t("tabs.rank")}
              </button>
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
            {tab === "duel" &&
              (trackedDuel ? (
                <LiveDuel
                  duel={trackedDuel}
                  now={now}
                  busy={busy}
                  onCancel={doCancelDuel}
                  onSettle={doSettle}
                  onExpire={doExpire}
                  onDone={() => setTracked(null)}
                />
              ) : (
                <DuelBuilder
                  player={player}
                  table={table}
                  vaultFree={vaultFree}
                  busy={busy}
                  onStart={doStartDuel}
                />
              ))}
          </>
        )}

        {log.length > 0 && (
          <section className="panel activity">
            <div className="panel__head">
              <h3>{t("activity.title")}</h3>
              {ready && (
                <button className="btn btn--link" onClick={logout} title={t("activity.forget.title")}>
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
          </section>
        )}
      </main>
      {tour && <Tutorial onClose={closeTour} onTab={tourTab} />}
    </div>
  );
}
