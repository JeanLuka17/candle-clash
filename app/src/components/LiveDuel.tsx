import { useEffect, useMemo, useRef, useState } from "react";
import { CardView } from "./CardView";
import { Sparkline } from "./Sparkline";
import { ASSETS, DIRECTION_LONG, DUEL_PENDING_VRF, DUEL_RESOLVED, DUEL_RUNNING, SETTLE_GRACE_S, VRF_TIMEOUT_S, WINNER } from "../lib/config";
import { explorerTx } from "../lib/chain";
import type { Duel } from "../lib/game";
import { fetchPrices, findEndPrices, fmtBps, fmtPrice, fmtPts, scoreSide, toNumber, type CardLine } from "../lib/prices";

type Props = {
  duel: Duel;
  now: number;
  busy: string | null;
  chipsBefore: bigint | null;
  chipsNow: bigint;
  onCancel: () => void;
  onSettle: () => void;
  onDone: () => void;
};

type History = { t: number; p: number }[][]; // per asset

/** Damage bar: centered on 0, scaled to the largest |damage| on the table. */
function DamageBar({ damage, scale }: { damage: bigint; scale: number }) {
  const v = Number(damage);
  const w = Math.min(50, (Math.abs(v) / scale) * 50);
  return (
    <div className="dmg" title={`${fmtPts(damage)} pts`}>
      <div className="dmg__axis" />
      <div className={`dmg__fill ${v >= 0 ? "is-pos" : "is-neg"}`} style={v >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
    </div>
  );
}

/**
 * One line for results that read as a paradox: the winner is whoever has the
 * higher score, even when both scores are negative.
 */
function explain(winner: number, me: bigint, bot: bigint): string | null {
  if (winner === 3) return null;
  const pair = `(${fmtPts(me)} vs ${fmtPts(bot)} pts)`;
  if (me < 0n && bot < 0n) {
    if (winner === 1) return `Los dos perdieron puntos, pero perdiste menos que el bot ${pair}.`;
    if (winner === 2) return `Los dos perdieron puntos, pero el bot perdió menos que tú ${pair}.`;
    return `Los dos perdieron exactamente lo mismo ${pair}.`;
  }
  if (me === 0n && bot === 0n) return "Ningún precio se movió lo suficiente: nadie hizo daño.";
  return null;
}

export function LiveDuel({ duel, now, busy, chipsBefore, chipsNow, onCancel, onSettle, onDone }: Props) {
  const end = duel.start_ts + duel.duration_s;
  const running = duel.status === DUEL_RUNNING;
  const resolved = duel.status === DUEL_RESOLVED;
  const [latest, setLatest] = useState<bigint[] | null>(null);
  const [history, setHistory] = useState<History>(() => [[], [], [], [], []]);
  const [final, setFinal] = useState<{ prices: bigint[]; sig: string } | null | "missing">(null);
  const key = duel.request_id.toString();
  const keyRef = useRef(key);

  // Reset when another duel is shown.
  useEffect(() => {
    keyRef.current = key;
    setLatest(null);
    setFinal(null);
    setHistory(
      duel.start_price.map((p, a) => (p > 0n ? [{ t: duel.start_ts, p: toNumber(p, a) }] : [])),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, duel.start_ts]);

  // Poll the oracle on the ER about once a second while the duel runs.
  useEffect(() => {
    if (!running) return;
    let stop = false;
    const tick = async () => {
      try {
        const { prices } = await fetchPrices();
        if (stop || keyRef.current !== key) return;
        const t = Date.now() / 1000;
        setLatest(prices);
        if (t <= end + 1)
          setHistory((h) => h.map((pts, a) => [...pts, { t: Math.min(t, end), p: toNumber(prices[a], a) }]));
      } catch (e) {
        console.warn("prices", e);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [running, key, end]);

  // After the settle: the exact end prices from the settle transaction log.
  useEffect(() => {
    if (!resolved || final !== null || duel.winner === 3) return;
    let stop = false;
    (async () => {
      for (let i = 0; i < 5 && !stop; i++) {
        const r = await findEndPrices(duel).catch(() => null);
        if (r) {
          if (!stop) {
            setFinal(r);
            setHistory((h) => h.map((pts, a) => [...pts, { t: end, p: toNumber(r.prices[a], a) }]));
          }
          return;
        }
        await new Promise((res) => setTimeout(res, 1500));
      }
      if (!stop) setFinal("missing");
    })();
    return () => {
      stop = true;
    };
  }, [resolved, final, duel, end]);

  const endPrices = final && final !== "missing" ? final.prices : latest;
  const started = duel.status !== DUEL_PENDING_VRF;
  const sides = useMemo(() => {
    if (!started || !endPrices) return null;
    return {
      me: scoreSide(duel.cards_a, duel.deck_a, duel.start_price, endPrices),
      bot: scoreSide(duel.cards_b, duel.deck_b, duel.start_price, endPrices),
    };
  }, [started, endPrices, duel]);

  const exactFinal = resolved && final && final !== "missing";
  const scoreMe = resolved ? duel.score_a : (sides?.me.total ?? 0n);
  const scoreBot = resolved ? duel.score_b : (sides?.bot.total ?? 0n);
  const matches = exactFinal && sides && sides.me.total === duel.score_a && sides.bot.total === duel.score_b;
  const scale = Math.max(5, ...[...(sides?.me.lines ?? []), ...(sides?.bot.lines ?? [])].map((l) => Math.abs(Number(l.damage))));

  // ----------------------------------------------------------------- header
  let phase: React.ReactNode;
  if (duel.status === DUEL_PENDING_VRF) {
    const wait = now - duel.start_ts;
    phase = (
      <>
        <span className="live__phase">Barajando el mazo del bot (VRF)… {wait} s</span>
        {wait >= VRF_TIMEOUT_S && (
          <button className="btn btn--ghost" onClick={onCancel} disabled={!!busy}>
            El VRF no llegó: cancelar y reembolsar
          </button>
        )}
      </>
    );
  } else if (running && now < end) {
    phase = <span className="live__clock">{end - now}<small> s</small></span>;
  } else if (running) {
    phase = (
      <>
        <span className="live__phase">Tiempo. Liquidando con el crank de MagicBlock…</span>
        {now - end > 3 && now - end <= SETTLE_GRACE_S && (
          <button className="btn btn--ghost" onClick={onSettle} disabled={!!busy}>
            Liquidar manualmente
          </button>
        )}
      </>
    );
  } else {
    const delta = chipsBefore !== null ? chipsNow - chipsBefore : null;
    const why = explain(duel.winner, duel.score_a, duel.score_b);
    phase = (
      <>
      <span className={`live__result is-w${duel.winner}`}>
        {WINNER[duel.winner]}
        {delta !== null && (
          <small className={delta > 0n ? "pos" : delta < 0n ? "neg" : ""}>
            {" "}
            {delta > 0n ? "+" : ""}
            {delta.toString()} fichas
          </small>
        )}
      </span>
      {why && <span className="live__why">{why}</span>}
      </>
    );
  }

  const progress = running ? Math.min(100, (100 * (now - duel.start_ts)) / duel.duration_s) : resolved ? 100 : 0;

  const row = (line: CardLine | null, i: number, cards: Duel["cards_a"], deck: Duel["deck_a"], hidden: boolean) => {
    const card = cards[i];
    const pick = deck[i];
    const pts = history[card.asset] ?? [];
    const dmg = line?.damage ?? 0n;
    return (
      <div className="live-row" key={i}>
        <CardView card={card} size="sm" faceDown={hidden} />
        {!hidden && (
          <div className="live-row__body">
            <div className="live-row__head">
              <span className={`dir-tag ${pick.direction === DIRECTION_LONG ? "is-long" : "is-short"}`}>
                {pick.direction === DIRECTION_LONG ? "▲ LONG" : "▼ SHORT"}
              </span>
              <span className="live-row__price">{line ? fmtPrice(line.end, card.asset) : "…"}</span>
              <span className={`live-row__move ${line && line.move > 0n ? "pos" : line && line.move < 0n ? "neg" : ""}`}>
                {line ? fmtBps(line.move, 3) : ""}
              </span>
            </div>
            <Sparkline
              points={pts}
              t0={duel.start_ts}
              t1={end}
              base={toNumber(duel.start_price[card.asset], card.asset)}
              tone={dmg > 0n ? "up" : dmg < 0n ? "down" : "flat"}
            />
            <div className="live-row__dmg">
              <DamageBar damage={dmg} scale={scale} />
              <span className={dmg > 0n ? "pos" : dmg < 0n ? "neg" : "muted"}>{fmtPts(dmg)}</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  const table = (title: string, lines: CardLine[], total: bigint) => (
    <div className="summary__side">
      <h4>{title}</h4>
      <table className="summary">
        <thead>
          <tr>
            <th>Carta</th>
            <th>Dir.</th>
            <th>Inicio</th>
            <th>Final</th>
            <th>Mov.</th>
            <th>Daño</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                {ASSETS[l.card.asset]}{" "}
                <span className="muted">
                  ×{(l.card.power_bps / 10_000).toLocaleString("es", { minimumFractionDigits: 2 })}
                </span>
              </td>
              <td className={l.pick.direction === DIRECTION_LONG ? "pos" : "neg"}>
                {l.pick.direction === DIRECTION_LONG ? "LONG" : "SHORT"}
              </td>
              <td>{fmtPrice(l.start, l.card.asset)}</td>
              <td>{fmtPrice(l.end, l.card.asset)}</td>
              <td className={l.move > 0n ? "pos" : l.move < 0n ? "neg" : ""}>{fmtBps(l.move, 3)}</td>
              <td className={l.damage > 0n ? "pos" : l.damage < 0n ? "neg" : ""}>{fmtPts(l.damage)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5}>Total</td>
            <td>{fmtPts(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <section className={`panel live ${resolved ? `is-w${duel.winner}` : ""}`}>
      <div className="live__top">
        <div className="score">
          <div className="score__side">
            <span className="score__label">Tú</span>
            <span className={`score__value ${scoreMe > scoreBot ? "is-leading" : ""}`}>{fmtPts(scoreMe)}</span>
          </div>
          <div className="live__center">{phase}</div>
          <div className="score__side score__side--bot">
            <span className="score__label">Bot</span>
            <span className={`score__value ${scoreBot > scoreMe ? "is-leading" : ""}`}>{fmtPts(scoreBot)}</span>
          </div>
        </div>
        <div className="bar bar--wide">
          <div className="bar__fill" style={{ width: `${progress}%` }} />
        </div>
        <p className="muted small center">
          Stake {duel.stake.toString()} fichas por lado · daño en puntos = movimiento en bps × dirección × poder
          {running && " · marcador en vivo estimado con el oracle del ER"}
        </p>
      </div>

      <div className="live__sides">
        <div className="live__side">
          {duel.cards_a.map((_, i) => row(sides?.me.lines[i] ?? null, i, duel.cards_a, duel.deck_a, false))}
        </div>
        <div className="duel-vs">VS</div>
        <div className="live__side">
          {duel.cards_b.map((_, i) => row(sides?.bot.lines[i] ?? null, i, duel.cards_b, duel.deck_b, !started))}
        </div>
      </div>

      {resolved && (
        <div className="summary-wrap">
          {duel.winner === 3 ? (
            <p className="muted">El duelo se anuló (liquidado fuera de plazo): se devolvieron los stakes.</p>
          ) : exactFinal && sides ? (
            <>
              <div className="summary__grid">
                {table("Tú", sides.me.lines, sides.me.total)}
                {table("Bot", sides.bot.lines, sides.bot.total)}
              </div>
              <p className="small muted">
                {matches ? "✓ Coincide con el puntaje registrado on-chain. " : "⚠ No coincide con el puntaje on-chain. "}
                Precios finales leídos del log de la{" "}
                <a href={explorerTx((final as { sig: string }).sig, "er")} target="_blank" rel="noreferrer">
                  transacción de liquidación
                </a>
                .
              </p>
            </>
          ) : final === "missing" ? (
            <p className="muted small">No encontré la transacción de liquidación para mostrar los precios finales.</p>
          ) : (
            <p className="muted small">Buscando los precios finales de la liquidación…</p>
          )}
          <button className="btn btn--primary" onClick={onDone}>
            Nuevo duelo
          </button>
        </div>
      )}
    </section>
  );
}
