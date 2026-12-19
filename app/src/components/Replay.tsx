import { useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { ArrowLeft, Pause, Play, RotateCcw } from "lucide-react";
import { DUEL_DURATION_S, DUEL_RESOLVED, DUEL_RUNNING, powerBps } from "../lib/config";
import { getLang } from "../lib/i18n";
import { confetti, sfx } from "../lib/fx";
import type { Duel } from "../lib/game";
import { scoreSide, toNumber } from "../lib/prices";
import { LiveDuel } from "./LiveDuel";
import samples from "../data/replay.json";

// Raw oracle values from analysis/data/er_samples.csv:1281–1341, one minute
// at 1 Hz. A demonstration with fixed picks, never a live transaction.
const prices = samples.map(row => row.map(BigInt));
const start = 1797356670;
const history = samples[0].map((_, a) => prices.map((row, i) => ({ t: start + i, p: toNumber(row[a], a) })));
const common = (asset: number) => ({ asset, rarity: 0, power_bps: powerBps({asset, rarity: 0}) });
const picks = (directions: number[]) => directions.map((direction, card_idx) => ({ card_idx, direction }));
const cards_a = [0, 1, 2].map(common);
const cards_b = [3, 4, 1].map(common);
const deck_a = picks([1, -1, 1]);
const deck_b = picks([1, 1, -1]);
const score_a = scoreSide(cards_a, deck_a, prices[0], prices[DUEL_DURATION_S]).total;
const score_b = scoreSide(cards_b, deck_b, prices[0], prices[DUEL_DURATION_S]).total;

export function Replay({onExit}: {onExit: () => void}) {
  const es = getLang() === "es";
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const done = frame === DUEL_DURATION_S;
  const [round, setRound] = useState(0);
  const restart = () => {
    setFrame(0);
    setPaused(false);
    setRound(n => n + 1);
  };
  useEffect(() => { document.querySelector(".replay")?.scrollIntoView({block:"start"}); }, [round]);
  useEffect(() => {
    if (paused || done) return;
    const id = setInterval(() => {
      if (!document.hidden && !document.querySelector("dialog[open]")) setFrame(i => Math.min(i + 1, DUEL_DURATION_S));
    }, 250);
    return () => clearInterval(id);
  }, [paused, done, round]);
  useEffect(() => {
    if (done && score_a > score_b) {
      sfx.win();
      confetti(45);
    }
  }, [done]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) onExit(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onExit]);
  const duel: Duel = {
    status: done ? DUEL_RESOLVED : DUEL_RUNNING, request_id: BigInt(round + 1),
    player_a: PublicKey.default, crank: PublicKey.default, cards_a, deck_a, cards_b, deck_b,
    stake: 5_000_000n, start_ts: start, start_price: prices[0], duration_s: DUEL_DURATION_S,
    score_a: done ? score_a : 0n, score_b: done ? score_b : 0n,
    winner: done ? (score_a > score_b ? 1 : score_b > score_a ? 2 : 0) : 0,
  };
  return (
    <section className="replay">
      <header>
        <button className="btn" onClick={onExit}><ArrowLeft size={16}/>{es ? "Volver" : "Back"}</button>
        <strong>{es ? "Demo · Precios históricos" : "Demo · Historical prices"} · 4×</strong>
        <button className="btn" disabled={done} onClick={() => setPaused(p => !p)}
          aria-label={paused ? (es ? "Continuar" : "Resume") : (es ? "Pausar" : "Pause")}>
          {paused ? <Play size={16}/> : <Pause size={16}/>}
        </button>
        <button className="btn" aria-label={es ? "Repetir" : "Replay"} onClick={restart}><RotateCcw size={16}/></button>
      </header>
      <LiveDuel key={round} duel={duel} now={start + frame} busy={null}
        replay={{prices: prices[frame], history: history.map(h => h.slice(0,frame+1)), paused,
          samples: prices.slice(0,frame+1).map((prices,tick)=>({prices,tick}))}}
        onDone={restart} onCancel={onExit} onSettle={onExit} onExpire={onExit} />
    </section>
  );
}
