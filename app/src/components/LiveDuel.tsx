import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import {
  DUEL_DURATION_S, DUEL_PENDING_VRF, DUEL_RESOLVED, DUEL_RUNNING, isVoid, SETTLE_GRACE_S, STALE_DUEL_S, VRF_TIMEOUT_S,
} from "../lib/config";
import { confetti, reducedMotion, shake, sfx } from "../lib/fx";
import { numLocale, t } from "../lib/i18n";
import type { Duel, Pick } from "../lib/game";
import type { Hand, Move, Rule, Scenario } from "../lib/arcade";
import { marketEvents, type MarketEvent } from "../lib/marketEvents";
import { synergyName } from "../lib/synergies";
import { MarketCue } from "./MarketCue";
import { explorerTx } from "../lib/chain";
import { useMatchReward, ShareResult } from "./MatchReview";
import { ArenaEffects } from "./ArenaEffects";
import { Cinematic, useBattleCinema } from "./Cinematic";
import { cinemaId, COMBO, comboVariant, topCards } from "../lib/moves";
import { ultimateName } from "../lib/tactics";
import { FighterStage } from "./FighterStage";
import { LiveCalls } from "./LiveCalls";
import { guardians, local as l } from "./CardView";
import { avatarUrl, useProfile } from "./ProfileContext";
import { record } from "../lib/progress";
import { callResult, fetchPrices, findEndPrices, MAX_QUOTE_AGE_S, scoreSide, toNumber } from "../lib/prices";
import { BattleHud, BattleFeed } from "./BattleHud";
import { BattleDeck } from "./BattleDeck";
import { BattleResult, BattleSummary } from "./BattleResult";
import "../styles/battle.css";

const FightReport = lazy(() => import("./FightReport").then(m => ({default:m.FightReport}))
  .catch(() => ({default: () => <p role="status">{l("Report unavailable.", "Análisis no disponible.")}</p>})));
type Sample = {tick: number; prices: bigint[]};

// Live sessions can open mid-fight or miss a quote. Never fill a gap from
// the future or count repeated reads of one publication as a quiet market.
function observedEvents(samples: Sample[]) {
  const events: MarketEvent[] = [];
  for (let i = 0; i < samples.length;) {
    let j = i + 1;
    while (j < samples.length && samples[j].tick - samples[j-1].tick <= 2) j++;
    const window = samples.slice(i,j);
    for (const e of marketEvents(window.map(s => s.prices), window.length-1)) {
      const warn = window[e.warn].tick;
      const start = warn + e.start - e.warn;
      const end = start + e.end - e.start;
      if (end <= DUEL_DURATION_S && (!events.length || warn >= events[events.length-1].end + 8))
        events.push({kind:e.kind,warn,start,end});
    }
    i = j;
  }
  return events;
}

/** In asset order. Raw oracle integers for scoring; seconds and decimal prices for charts. */
export type BattleReplay = {
  prices: bigint[]; history: { t: number; p: number }[][]; publishTime?: number;
  side?: ReturnType<typeof scoreSide>; paused?: boolean;
  events?: MarketEvent[];
  samples?: Sample[];
  review?: {round:Scenario; hand:Hand; opponent:Hand; moves:Move[]};
};

type Props = {
  duel: Duel;
  now: number;
  busy: string | null;
  onCancel: () => void;
  onSettle: () => void;
  onExpire: () => void;
  onDone: () => void;
  replay?: BattleReplay;
  practice?: { mode: Rule; id: string; initial: Pick[]; rival: string; action: string; moves: Move[];
    challengeDay?: number; paused: boolean; powerControls: ReactNode;
    arena: number; skins?: number[]; boss?: number; slot: number; select?: (slot:number) => void; warning:number; turn:boolean };
  watch?: boolean;
  sessionActive?: boolean;
  startSig?: string;
  onRematch?: () => void;
  children?: ReactNode;
};

type Settlement = { prices: bigint[]; sig: string } | "missing" | null;

const liveId = (duel: Duel) => `er:${duel.request_id}:${duel.start_ts}`;
const searches = new Map<string, ReturnType<typeof findEndPrices>>();

// Share only the RPC work across remounts. Spectators can stop retrying on exit.
function settlement(duel: Duel, cancelled?: () => boolean) {
  async function lookup() {
    for (let attempt = 0; attempt < 8; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 1500));
      if (cancelled?.()) break;
      const result = await findEndPrices(duel).catch(() => null);
      if (result) return result;
    }
    return null;
  }
  const key = `${duel.player_a}:${liveId(duel)}`;
  const pending = searches.get(key);
  if (pending) return pending;
  if (cancelled) return lookup();
  const request = lookup().finally(() => searches.delete(key));
  searches.set(key, request);
  return request;
}

function scoreBattle(duel: Duel, prices: bigint[], side?: BattleReplay["side"]) {
  const resolved = duel.status === DUEL_RESOLVED;
  const started = duel.status !== DUEL_PENDING_VRF && duel.start_price.length > 0 && duel.start_price.every(p => p > 0n);
  const ready = started && !(resolved && isVoid(duel.winner)) && prices.length === duel.start_price.length;
  const me = side ?? (ready ? scoreSide(duel.cards_a, duel.deck_a, duel.start_price, prices) : null);
  const bot = ready ? scoreSide(duel.cards_b, duel.deck_b, duel.start_price, prices) : null;
  const a = resolved ? duel.score_a : me?.total ?? 0n;
  const b = resolved ? duel.score_b : bot?.total ?? 0n;
  return { started, ready, me, bot, a, b, matches: me?.total === a && bot?.total === b };
}

export function LiveDuel(props: Props) {
  const key = props.duel.request_id.toString();
  // A replay uses the historical stream and never mounts the oracle or log search.
  return props.replay
    ? <Battle key={key} {...props} data={props.replay} />
    : <LiveSession key={`${key}:${props.duel.start_ts}`} {...props} />;
}

function LiveSession(props: Props) {
  const { duel, now } = props;
  const end = duel.start_ts + duel.duration_s;
  const running = duel.status === DUEL_RUNNING;
  const left = Math.ceil(end - now);
  const active = running && left > 0;
  const resolved = duel.status === DUEL_RESOLVED;
  const [data, setData] = useState<BattleReplay>(() => ({
    prices: [],
    samples: duel.start_price.length === 5 && duel.start_price.every(p=>p>0n) ? [{tick:0,prices:duel.start_price}] : [],
    history: duel.start_price.map((p, a) => p > 0n ? [{ t: duel.start_ts, p: toNumber(p, a) }] : []),
  }));
  const [final, setFinal] = useState<Settlement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { update } = useProfile();
  const id = liveId(duel);
  const ownMatch = !props.watch && !props.practice;

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      const start = Date.now();
      try {
        const { prices, publishTime } = await fetchPrices();
        if (stopped) return;
        const time = Math.min(Date.now() / 1000, end);
        const tick = publishTime - duel.start_ts;
        if (tick > 0 && tick < duel.duration_s) setData(old => {
          if (old.publishTime !== undefined && old.publishTime >= publishTime) return old;
          return {
            prices, publishTime, samples:[...(old.samples ?? []),{tick,prices}],
            history: old.history.map((pts, a) => [...pts, { t: time, p: toNumber(prices[a], a) }]),
          };
        });
      } catch (e) {
        console.warn("prices", e);
      }
      if (!stopped) timer = setTimeout(tick, Math.max(0, 1000 - (Date.now() - start)));
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, end]);

  useEffect(() => {
    if (!resolved || isVoid(duel.winner)) return;
    let stopped = false;
    settlement(duel, ownMatch ? undefined : () => stopped).then(result => {
      // useMatchReward saves the result immediately. Keep its wallet's updater even
      // if a rematch replaces this screen before the settlement log arrives.
      if (ownMatch && result) update(p => {
        const match = p.history.find(m => m.mode === "live" && m.id === id);
        if (!match || match.damage) return p;
        const { me, matches } = scoreBattle(duel, result.prices);
        if (!matches || !me) return p;
        const damage = me.lines.map(line => Number(line.damage));
        return record(p, { ...match, damage, sig: result.sig });
      });
      if (stopped) return;
      if (!result) return setFinal("missing");
      setFinal(result);
      setData(({ history, samples }) => ({
        prices: result.prices,
        samples: [...(samples ?? []), { tick:duel.duration_s, prices:result.prices }],
        history: history.map((pts, a) => [
          ...pts.filter((pt) => pt.t < end),
          { t: end, p: toNumber(result.prices[a], a) },
        ]),
      }));
    });
    return () => { stopped = true; };
  }, [resolved, duel.winner, end, ownMatch, id, update]);

  const sawRunning = useRef(false);
  useEffect(() => {
    if (running) sawRunning.current = true;
    if (running && left > 0 && left <= 5) sfx.tick(left === 1);
  }, [running, left]);
  useEffect(() => {
    if (!resolved || !sawRunning.current) return;
    sawRunning.current = false;
    if (props.watch) return;
    if (duel.winner === 1) {
      sfx.win();
      confetti();
    } else if (duel.winner === 2) {
      sfx.lose();
      shake(panel.current);
    }
  }, [resolved, duel.winner]);

  return <div ref={panel}><Battle {...props} data={data} final={final} /></div>;
}

function Battle({ data, final, ...props }: Props & { data: BattleReplay; final?: Settlement }) {
  const { duel, now, replay, busy, onDone, practice, watch } = props;
  const pending = duel.status === DUEL_PENDING_VRF;
  const resolved = duel.status === DUEL_RESOLVED;
  const voided = resolved && isVoid(duel.winner);
  const left = Math.ceil(duel.start_ts + duel.duration_s - now);
  const settling = duel.status === DUEL_RUNNING && left <= 0;
  const delayed = !replay && duel.status === DUEL_RUNNING && left > 0 &&
    now - (data.publishTime ?? duel.start_ts) > MAX_QUOTE_AGE_S;
  const { started, ready, me, bot, a, b, matches } = scoreBattle(duel, data.prices, data.side);
  const exact = !!replay || (!!final && final !== "missing");
  const winners = duel.winner === 1 ? me : duel.winner === 2 ? bot : null;
  const mvp = resolved && exact && matches && winners
    ? topCards(winners.lines) : [];
  const player = watch ? duel.player_a.toBase58().slice(0, 5) : t("live.you");
  const rival = practice?.rival ?? "NEXUS";
  const lesson = practice?.mode === "lesson";
  const hud = { duel, now, a, b, left, replay: !!replay, player, rival, watch, lesson,
    practice: !!practice, pvp: practice?.mode === "pvp", pulse: practice?.mode==="pulse", boss: practice?.boss };
  const trailed = useRef(false);
  useEffect(() => {
    if (!resolved && !delayed && left <= 10 && left > 0 && a < b) trailed.current = true;
  }, [resolved, delayed, a, b, left]);
  const comeback = resolved && duel.winner === 1 && trailed.current;
  const sig = final && final !== "missing" ? final.sig : undefined;
  const valid = resolved && !voided;
  const verified = valid && exact && matches && !!me;
  const mode = practice?.mode ?? "live";
  const id = practice?.id ?? liveId(duel);
  const report = valid && !watch && (!replay || (!!practice && !lesson));
  const active = !pending && !resolved && !delayed && left > 0 && !practice?.paused && !replay?.paused;
  const action = practice?.moves[practice.moves.length - 1];
  const skins = practice?.skins;
  const frame = duel.duration_s - left;
  const events = useMemo(() => data.events ?? observedEvents(data.samples ?? []), [data.events,data.samples]);
  const market = !resolved && !delayed ? events.find(e => frame >= e.warn && frame < e.end) : undefined;
  const danger = !!practice?.warning || practice?.turn || (!!market && frame < market.start && !!practice);
  // Keep the final pose on screen briefly even when there's no MVP cut-in.
  // A delayed settlement log can enrich the report but never reopen the arena.
  const [curtain, setCurtain] = useState(resolved);
  useEffect(() => {
    if (!resolved || lesson || curtain) return;
    if (voided || reducedMotion() || document.hidden) { setCurtain(true); return; }
    const timer = window.setTimeout(() => setCurtain(true), 1450);
    return () => window.clearTimeout(timer);
  }, [resolved, lesson, curtain, voided]);
  const {shot, setShot, stars, finished} = useBattleCinema({
    me, bot, tick: data.publishTime ?? now, left, active:active && !danger, verified:verified && !curtain,
    mvp, winner: duel.winner, mode, comeback, boss:practice?.boss !== undefined ? cinemaId(practice.boss) : undefined,
  });
  const shown = useRef(-1);
  useEffect(() => {
    if (!action || action.frame <= shown.current) return;
    shown.current = action.frame;
    if (!active || !me || danger || reducedMotion() || left <= 3) return;
    if (action.kind === "ultimate") {
      const line = me.lines[action.index];
      const asset = line.card.asset;
      // The fourth clip is each guardian's finisher, except Blitz's Rocket.
      setShot({asset, variant:asset === 3 ? 2 : 3, ultimate:ultimateName(asset,numLocale()==="es"),
        cards:[line], rival:false, duration:1700});
    } else if (action.kind === "combo") {
      const cards = action.partner !== undefined ? [me.lines[action.index],me.lines[action.partner]]
        : me.lines.filter(line => line.damage > 0n);
      if (cards.length < 2) return;
      const variant = comboVariant(cards.map(c => c.card.asset));
      const synergy = action.partner !== undefined ?
        synergyName(cards[0].card.asset,cards[1].card.asset,numLocale()==="es") : undefined;
      setShot({asset:COMBO, variant, cards, rival:false, duration:synergy ? 2000 : 1500, synergy});
    }
  }, [action,active,me,danger,left,setShot]);
  // The tutorial replaces the entire battle with its own result step.
  // Keep the arena mounted through the final shot, including manual skips.
  useEffect(() => {
    if (lesson && finished && !shot) onDone();
  }, [lesson, finished, shot, onDone]);
  const remaining = lesson ? Math.ceil(left / 4) : left;
  const bestSlot = (team:typeof me) => team ? team.lines.reduce((best,line,i) =>
    line.damage > team.lines[best].damage ? i : best,0) : 0;
  const [focusCard,setFocusCard] = useState(0);
  const [calls,setCalls] = useState(0);
  const reward = useMatchReward(report, { duel, lines:verified ? me?.lines : undefined, id, mode,
    initial:practice?.initial, moves:practice?.moves, challengeDay:practice?.challengeDay, comeback, sig,
    callXP:calls*5, boss:practice?.boss });
  const quick = !replay && !watch && started && !resolved && left>0;
  const focus = quick ? focusCard : practice?.select ? practice.slot : bestSlot(me);
  const ally = duel.cards_a[focus]?.asset ?? 0;
  const rivalCard = duel.cards_b[bestSlot(bot)];
  const enemy = practice?.boss ?? rivalCard?.asset ?? 5;
  const results = resolved && !lesson && curtain && (!shot || danger);
  const rivalWin = duel.winner === 2;
  const star = !rivalWin && mvp.length ? duel.cards_a.indexOf(mvp[0].card) : focus;
  const champion = rivalWin ? (mode === "pvp" ? enemy : practice?.boss ?? 5) : duel.cards_a[star]?.asset ?? ally;
  const finish = watch ? l("Other duels","Otros duelos") : practice?.action;
  const hits = results && verified && me && !watch
    ? me.lines.filter((line,i) => callResult({ ...line, pick:practice?.initial[i] ?? line.pick }) === "hit").length : null;
  const pairCount = practice?.moves.filter(m => m.partner !== undefined).length ?? 0;

  return (
    <section className={results ? "battle results" : `battle brawl ${practice?.select ? "is-tactical" : ""}`} data-tour="live">
      {results ? <BattleResult duel={duel} player={player} rival={rival} watch={watch} demo={!!replay && !practice}
        arcade={practice?.mode} fighter={champion} arena={practice?.arena ?? 0}
        rank={rivalWin ? rivalCard?.rarity ?? 0 : skins?.[star] ?? duel.cards_a[star]?.rarity ?? 0}
        onDone={onDone} action={finish} onRematch={props.onRematch} busy={!!busy} extra={props.children}
        share={report && <ShareResult duel={duel} mode={mode} rival={rival} initial={practice?.initial}/>}
        reward={<>
          {(mvp.length > 0 || hits !== null) && <div className="finale-feats">
            {mvp.length > 0 && <strong>MVP · {mvp.map(({card}) => guardians[card.asset]).join(" + ")} · {rivalWin ? rival : player}</strong>}
            {hits !== null && <span>{hits}/{duel.cards_a.length} {l("opening calls correct","aciertos iniciales")}</span>}
            {pairCount > 0 && <span>{l("Synergies","Sinergias")}: {pairCount}</span>}
          </div>}
          {reward}
        </>}>
        <BattleSummary duel={duel} me={me} bot={bot} matches={matches} replay={!!replay} watch={watch}
          sig={sig ?? null} missing={final === "missing"} player={player} rival={rival} initial={practice?.initial}
          action={finish} busy={!!busy} onDone={onDone}>
          {mvp.length > 0 && <div className="mvp-banner">
            {mvp.map(({card},i) => <img key={i} src={avatarUrl(card.asset)} alt="" className="fighter-skin"
              data-rank={duel.winner===1 ? skins?.[duel.cards_a.indexOf(card)] ?? card.rarity : card.rarity}/>)}
            MVP · {mvp.map(({card}) => guardians[card.asset]).join(" + ")} · {duel.winner === 1 ? player : rival}</div>}
          {valid && <Suspense fallback={<p role="status">{l("Loading report…","Cargando análisis…")}</p>}>
            <FightReport duel={duel} review={data.review} samples={data.samples} events={events}
              verified={verified} watch={watch} rival={rival}/>
          </Suspense>}
        </BattleSummary>
      </BattleResult> : <div className={`battle-field ${active && left <= 10 ? "is-clutch" : ""}`}>
        <BattleHud {...hud} />
        {started && !voided && <FighterStage arena={practice?.arena ?? 0} ally={ally} enemy={enemy}
          environment={market && frame >= market.start ? market.kind : undefined}
          notice={market && <MarketCue event={market} frame={frame} tactical={!!practice} active={active}/>}
          allyRank={skins?.[focus] ?? duel.cards_a[focus]?.rarity} enemyRank={rivalCard?.rarity}
          active={active} tick={frame} winner={resolved ? duel.winner : 0} a={a} b={b}
          action={action} alert={practice?.warning} paused={practice?.paused || replay?.paused}/>}
        <ArenaEffects active={active} paused={practice?.paused || replay?.paused} left={left} remaining={remaining} lead={a > b ? 1 : a < b ? -1 : 0}
          boss={mode==="boss"} outcome={valid && duel.winner ? duel.winner===1 ? "win" : "lose" : undefined}
          perfect={!!(verified && me?.lines.every(line => line.damage > 0n))} comeback={comeback} done={valid} watch={watch}/>
        {!watch && !replay && (pending || settling) && <PendingControls {...props} />}
        {!resolved && props.children}
        <div className="battle-board">
          <BattleDeck name={player} duel={duel} history={data.history} lines={me?.lines} mvp={mvp} now={now}
            active={active} star={stars[0]} shot={shot} action={action} skins={skins}
            selected={quick ? focusCard : practice?.slot} select={quick ? setFocusCard : practice?.select} />
          <div className="battle-vs" aria-hidden><span>{player}</span><b>VS</b><span>{rival}</span></div>
          <BattleDeck name={rival} duel={duel} history={data.history} lines={bot?.lines} mvp={mvp} now={now}
            active={active} star={stars[1]} shot={shot} rival hidden={!started} />
        </div>
        {practice?.powerControls}
        {quick && <LiveCalls asset={ally} prices={data.prices} tick={data.publishTime ?? 0}
          now={now} left={left} active={active} hits={calls} onHit={() => setCalls(n=>n+1)}/>}
        {!lesson && <BattleFeed {...hud} delayed={delayed} estimates={resolved && ready && !exact} />}
        {shot && !danger && <Cinematic key={`${shot.asset}:${shot.variant}:${shot.synergy ?? ""}`}
          arena={practice?.arena} shot={shot} close={() => setShot(undefined)}
          ranks={shot.cards.map(({card}) => shot.rival ? card.rarity : skins?.[duel.cards_a.indexOf(card)] ?? card.rarity)}
          board={{a,b,left:remaining,player,rival}}/>}
      </div>}
      {!replay && <details className="magic">
        <summary>MagicBlock Live · {pending ? "VRF" : resolved ? l("Final", "Final") : delayed || !data.publishTime
          ? l("Waiting for prices", "Esperando precios") : "Oracle 5/5"}</summary>
        <div>
          <span>Oracle <b>{resolved ? (sig && matches ? l("Matched", "Coincide") : "—")
            : !data.publishTime ? "—" : `${delayed ? l("Delayed", "Atrasado") : "5/5"} · ${Math.max(0, now - data.publishTime)} s`}</b></span>
          <span>VRF <b>{pending ? l("Pending", "Pendiente") : started ? l("Deck received", "Mazo recibido") : "—"}</b></span>
          {!watch && <span>Session key <b>{props.sessionActive ? l("Active","Activa") : l("Expired","Vencida")}</b></span>}
          <span>{l("Settlement", "Liquidación")} <b>{voided ? l("Void","Anulado") : resolved ? l("Settled","Liquidado") :
            pending ? "—" : l("Auto · Hydra", "Automática · Hydra")}</b></span>
          {props.startSig && <a target="_blank" rel="noreferrer" href={explorerTx(props.startSig,"er")}>{l("Request","Solicitud")} ↗</a>}
          {sig && <a target="_blank" rel="noreferrer" href={explorerTx(sig,"er")}>{l("Settlement","Liquidación")} ↗</a>}
        </div>
      </details>}
    </section>
  );
}

function PendingControls({ duel, now, busy, onCancel, onSettle, onExpire }: Props) {
  const es = numLocale() === "es";
  const vrf = duel.status === DUEL_PENDING_VRF;
  const elapsed = Math.max(0, Math.floor(now - duel.start_ts - (vrf ? 0 : duel.duration_s)));
  const late = !vrf && elapsed > SETTLE_GRACE_S;
  const disabled = !!busy;
  const working = busy === "settle" || busy === "cancel-duel" || busy === "expire";
  let message = t("live.settling");
  if (vrf) {
    message = elapsed < VRF_TIMEOUT_S
      ? (es ? "Barajando el mazo de NEXUS" : "Shuffling NEXUS’s deck") + ` · VRF ${elapsed} s`
      : es ? "El VRF sigue pendiente. Puedes cancelar y recuperar tu apuesta." : "VRF still pending. You can cancel for a refund.";
  } else if (late) {
    message = es ? "Plazo agotado. Liquidar ahora anula el duelo y devuelve tu apuesta." : "Time expired. Settling now voids the duel and refunds your stake.";
  }
  if (working) message = es ? "Confirmando la transacción…" : "Confirming transaction…";
  return (
    <div className="battle-controls" aria-busy={working}>
      <span role="status">
        {(working || (vrf ? elapsed < VRF_TIMEOUT_S : !late)) && <LoaderCircle size={16} aria-hidden />}
        {message}
      </span>
      {vrf && elapsed >= VRF_TIMEOUT_S && (
        <button type="button" className="btn btn--primary" disabled={disabled} onClick={onCancel}>
          {es ? "Cancelar y reembolsar" : "Cancel & refund"}
        </button>
      )}
      {!vrf && elapsed >= 3 && (
        <button type="button" className="btn btn--primary" disabled={disabled} onClick={onSettle}>
          {t("live.settleManual")}
        </button>
      )}
      {elapsed >= STALE_DUEL_S && (
        <button type="button" className="btn btn--ghost" disabled={disabled} onClick={onExpire}>
          {es ? "Expirar y reclamar" : "Expire & claim"}
        </button>
      )}
    </div>
  );
}
