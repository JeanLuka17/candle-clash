import { useEffect, useState } from "react";
import { ASSETS, fmtPower, SELL_PRICE_BY_RARITY, fmtUsdc } from "../lib/config";
import type { Card } from "../lib/game";
import { fetchPrices, fmtMove, fmtPrice, moveCbps, MAX_QUOTE_AGE_S, toNumber } from "../lib/prices";
import { rarityName } from "../lib/i18n";
import { local as l } from "./CardView";
import { Sparkline } from "./Sparkline";

type Tick = { prices: bigint[]; publishTime: number };

export function MarketIntel({ past }: { past?: bigint[][] }) {
  const [ticks, setTicks] = useState<Tick[]>([]);
  useEffect(() => {
    if (past) return;
    let stop = false;
    let timer: number;
    let expiry: number;
    const read = async () => {
      const q = document.hidden ? null : await fetchPrices().catch(() => null);
      if (stop) return;
      clearTimeout(expiry);
      if (q) {
        setTicks(old => {
          if (old.length && old[old.length - 1].publishTime >= q.publishTime) return old;
          return [...old.filter(x => q.publishTime - x.publishTime <= 30), q];
        });
        expiry = window.setTimeout(() => setTicks([]), (q.publishTime + MAX_QUOTE_AGE_S) * 1000 - Date.now());
      } else setTicks([]);
      timer = window.setTimeout(read, 1800);
    };
    read();
    return () => { stop = true; clearTimeout(timer); clearTimeout(expiry); };
  }, [past]);
  const data = past ? past.map((prices, publishTime) => ({ prices, publishTime })) : ticks;
  const first = data[0], last = data[data.length - 1];
  return <div className="intel">
    <div className="arc-row">
      <b>{past ? l("Historical · before the round", "Histórico · antes del duelo") : "MagicBlock"}</b>
      {first ? <small>{last.publishTime - first.publishTime} s · {l("Volatility", "Volatilidad")}</small>
        : <small>{l("Waiting for fresh prices…", "Esperando precios recientes…")}</small>}
    </div>
    {first && <div className="intel-strip">{ASSETS.map((name, i) => {
      const p = last.prices[i];
      const move = moveCbps(first.prices[i], p);
      const points = data.map(x => ({ t: x.publishTime, p: toNumber(x.prices[i], i) }));
      const values = points.map(pt => pt.p);
      const span = (Math.max(...values) - Math.min(...values)) / values[0];
      return <div key={name}>
        <b>{name}</b> <span>${fmtPrice(p, i)}</span>
        <Sparkline points={points} t0={first.publishTime} t1={last.publishTime} base={values[0]}
          tone={move > 0n ? "up" : move < 0n ? "down" : "flat"}/>
        <strong className={move > 0n ? "pos" : move < 0n ? "neg" : ""}>{fmtMove(move)}</strong>
        <small>{values.length < 3 ? "—" : span < .0002 ? l("Low","Baja") : span < .0007 ? l("Medium","Media") : l("High","Alta")}</small>
      </div>;
    })}</div>}
  </div>;
}

export function Compare({ cards }: { cards: Card[] }) {
  const [pair, setPair] = useState([0, 1]);
  return <details className="compare">
    <summary>{l("Compare two cards", "Comparar dos cartas")}</summary>
    <div>{pair.map((index,i) => {
      const c = cards[index] ?? cards[i];
      if (!c) return null;
      return <div key={i}>
        <select aria-label={`${l("Card", "Carta")} ${i+1}`} value={cards.indexOf(c)}
          onChange={e => setPair(pair.map((x,j) => j === i ? Number(e.target.value) : x))}>
          {cards.map((a,k) => <option key={k} value={k}>#{k+1} {ASSETS[a.asset]} · {rarityName(a.rarity)}</option>)}
        </select>
        <strong>{fmtPower(c)}</strong>
        <span>{l("Sale", "Venta")} · {fmtUsdc(SELL_PRICE_BY_RARITY[c.rarity])} cUSDC</span>
      </div>;
    })}</div>
    <p>{l("Power multiplies both gains and losses.", "El poder amplifica tanto los aciertos como las pérdidas.")}</p>
  </details>;
}
