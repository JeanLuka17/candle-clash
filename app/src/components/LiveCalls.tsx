import { useEffect, useState } from "react";
import { ASSETS } from "../lib/config";
import { fmtPrice } from "../lib/prices";
import { playSkill } from "../lib/fx";
import { local as l } from "./CardView";

type Call = { asset:number; direction:number; start:bigint; until:number };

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
    setCall({asset,direction,start:prices[asset],until:Math.max(now,tick)+5});
    playSkill("swap");
  };
  const disabled = !active || !!call || left<=6 || !prices[asset];
  return <section className="live-calls">
    <div>
      <b>{l("Quick call","Predicción rápida")} · {hits*5} XP</b>
      <small>{l("Local XP only. Your stake and score stay separate.",
        "Solo XP local. No cambia la apuesta ni el marcador.")}</small>
    </div>
    <span role="status">
      {call ? `${ASSETS[call.asset]} ${call.direction>0 ? "↑" : "↓"} $${fmtPrice(call.start,call.asset)} · ${Math.max(0,call.until-now)}s`
        : result ? `${ASSETS[result.asset]} ${result.diff>0n?"↑":result.diff<0n?"↓":"="} · ${result.win?"+5 XP":"0 XP"}`
        : l("Tap a card. Where will its price be in 5s?", "Toca una carta. ¿Qué hará su precio en 5 s?")}
    </span>
    <div className="call-buttons">
      <button disabled={disabled} onClick={() => choose(1)}>{ASSETS[asset]} ↑ {l("Up","Sube")}</button>
      <button disabled={disabled} onClick={() => choose(-1)}>{ASSETS[asset]} ↓ {l("Down","Baja")}</button>
    </div>
  </section>;
}
