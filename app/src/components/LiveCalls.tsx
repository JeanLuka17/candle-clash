import { useEffect, useState } from "react";
import { ASSETS } from "../lib/config";
import { fmtPrice } from "../lib/prices";
import { playSkill } from "../lib/fx";
import { local as l } from "./CardView";
import { BattleOrb } from "./TacticsConsole";

type Call = { asset:number; direction:number; start:bigint; until:number };
const callSeconds = 5;

// Short calls are a local side game. The settled duel always uses the signed
// opening hand. Resolve on a new oracle publication, never the wall clock alone.
export function LiveCalls({asset, prices, tick, now, left, active, hits, onHit}: {
  asset:number; prices:bigint[]; tick:number; now:number; left:number;
  active:boolean; hits:number; onHit:()=>void;
}) {
  const [call,setCall] = useState<Call>();
  const [result,setResult] = useState<{asset:number; win:boolean; diff:bigint}>();
  useEffect(() => {
    if (!active || !call || tick < call.until || !prices[call.asset]) return;
    const diff = prices[call.asset]-call.start;
    const win = diff * BigInt(call.direction) > 0n;
    if (win) {onHit(); playSkill("counter");}
    setResult({asset:call.asset,win,diff});
    setCall(undefined);
  }, [call,prices,tick,active,onHit]);
  const choose = (direction:number) => {
    if (!active || call || left<=6 || !prices[asset]) return;
    setResult(undefined);
    setCall({asset,direction,start:prices[asset],until:Math.max(now,tick)+callSeconds});
    playSkill("swap");
  };
  const seconds = call ? Math.max(0,call.until-now) : 0;
  const reason = call && seconds ? l(`Call in progress · ${seconds} s`,`Predicción en curso · ${seconds} s`)
    : left<=6 ? l("Calls closed","Predicciones cerradas")
    : !active || call || !prices[asset] ? l("Waiting for prices","Esperando precios") : "";
  const option = (direction:number) => {
    const up = direction > 0;
    const symbol = ASSETS[call?.asset ?? asset];
    const cooldown = call?.direction === direction && seconds > 0
      ? {left:seconds,total:Math.max(callSeconds,seconds)} : undefined;
    return <BattleOrb kind={up ? "up" : "down"} label={`${symbol} ${up ? l("Up","Sube") : l("Down","Baja")}`}
      hint={l(`+5 XP if ${symbol} is ${up ? "higher" : "lower"} in 5 s.`,
        `+5 XP si ${symbol} ${up ? "sube" : "baja"} en 5 s.`)}
      reason={reason} cooldown={cooldown} onCast={() => choose(direction)}/>;
  };
  return <section className="live-calls">
    <div>
      <b>{l("Quick call","Predicción rápida")} · {hits*5} XP</b>
      <small>{l("Local XP only. Your stake and score stay separate.",
        "Solo XP local. No cambia la apuesta ni el marcador.")}</small>
    </div>
    <span role="status">
      {call ? `${ASSETS[call.asset]} ${call.direction>0 ? "↑" : "↓"} $${fmtPrice(call.start,call.asset)} · ${seconds ? `${seconds}s` : l("Waiting for prices","Esperando precios")}`
        : result ? `${ASSETS[result.asset]} ${result.diff>0n?"↑":result.diff<0n?"↓":"="} · ${result.win?"+5 XP":"0 XP"}`
        : l("Tap a card. Where will its price be in 5s?", "Toca una carta. ¿Qué hará su precio en 5 s?")}
    </span>
    <div className="call-buttons">
      {option(1)}{option(-1)}
    </div>
  </section>;
}
