import { useEffect, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { ASSETS } from "../lib/config";
import type { Move } from "../lib/arcade";
import { getLang } from "../lib/i18n";
import { fmtPts, type CardLine } from "../lib/prices";
import { record, snapshotDeck, type Mode } from "../lib/progress";
import { arcadeValue, chipNet, signedChips, virtualDollars, virtualNet } from "../lib/rewards";
import type { Duel, Pick } from "../lib/game";
import { guardians, local as l } from "./CardView";
import { avatarUrl, badges, modeName, useProfile } from "./ProfileContext";
import { fighters } from "./FighterStage";

export function ArcadeTerms({mode}: {mode: Exclude<Mode, "live" | "lesson">}) {
  return <p className="arcade-terms">
    <b>{l("Virtual dollars", "Dólares virtuales")}</b>
    <span className="pos">{l("Win", "Victoria")} +${arcadeValue[mode]}</span>
    <span className="neg">{l("Loss", "Derrota")} −${arcadeValue[mode]}</span>
    <span>{l("Tie $0 · No cash value", "Empate $0 · Sin valor real")}</span>
  </p>;
}

type Result = {
  duel: Duel;
  lines?: CardLine[];
  id: string;
  mode: Mode;
  comeback: boolean;
  initial?: Pick[];
  moves?: Move[];
  callXP?: number;
  boss?: number;
  challengeDay?: number;
  sig?: string;
};

// Record on settlement, independently of the celebration timer or selected tab.
export function useMatchReward(enabled: boolean, { duel, lines, id, mode, comeback, initial, moves, challengeDay, sig, callXP, boss }: Result) {
  const { profile, update } = useProfile();
  const [before] = useState(profile);
  const previous = enabled && profile.history.find(m => m.id === id);
  useEffect(() => {
    if (!enabled || (previous && (!lines || previous.damage))) return;
    const match = {
      id, mode, at: Date.now(), comeback, moves, challengeDay, sig, callXP, boss, a: Number(duel.score_a), b: Number(duel.score_b),
      chipNet: mode === "live" ? chipNet(duel.stake, duel.winner).toString() : undefined,
      deck: snapshotDeck(duel.cards_a, initial ?? duel.deck_a), damage: lines?.map(x => Number(x.damage)),
    };
    update(p => record(p, match));
  }, [enabled, id, mode, comeback, sig, duel, initial, lines, moves, challengeDay, previous, update, callXP, boss]);
  if (!enabled) return null;
  if (mode === "pvp" && before.signedMatches.includes(id))
    return <small>{l("Replay · already counted", "Repetición · ya contabilizada")}</small>;
  const gained = profile.xp - before.xp;
  if (!gained) return null;
  return <div className="xp-reward" role="status">+{gained} XP
    {profile.trophies.filter(n=>!before.trophies.includes(n)).map(n=><span key={n}>★ Avatar · {fighters[n]}</span>)}
    {badges.map((name, i) => profile.badges[i] && !before.badges[i] && <span key={name}>★ {name}</span>)}
  </div>;
}

export function Analysis({ duel, flips, rival }: {
  duel: Duel; flips: {asset: number; direction: number; gain: bigint; dropped: number}[]; rival: string;
}) {
  const [choice, setChoice] = useState<number | null>(null);
  const flip = choice !== null ? flips[choice] : undefined;
  const alt = flip ? duel.score_a + flip.gain : null;
  return <div className="what-if">
    <strong>{l("What if you had called it differently?", "¿Y si hubieras elegido otra dirección?")}</strong>
    <p>{l("Flip one opening call. Replay the same prices and recheck later actions.",
      "Invierte una predicción inicial. Se usan los mismos precios y se revalidan las acciones posteriores.")}</p>
    <div className="arc-row">
      {flips.map(({asset,direction}, i) => <button key={i} className="btn" aria-pressed={choice === i}
        onClick={() => setChoice(choice === i ? null : i)}>
        {ASSETS[asset]} {direction < 0 ? "↓ SHORT" : "↑ LONG"}
      </button>)}
    </div>
    {alt !== null && <output>{fmtPts(alt)} vs {rival} {fmtPts(duel.score_b)} · <b>
      {alt === duel.score_b ? l("Tie", "Empate") : alt > duel.score_b ? l("Win", "Victoria") : l("Loss", "Derrota")}
    </b>{!!flip?.dropped && <small> · {l("Later actions ruled out","Acciones posteriores invalidadas")}: {flip.dropped}</small>}</output>}
  </div>;
}

async function makeCard(duel: Duel, mode: Mode, rival: string, alias: string, initial?: Pick[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d")!;
  const arts = await Promise.all(duel.cards_a.map(async c => {
    const img = new Image();
    img.src = avatarUrl(c.asset);
    await img.decode();
    return img;
  }));
  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, "#090e22");
  bg.addColorStop(1, "#45217e");
  ctx.fillStyle = bg;
  ctx.fillRect(0,0,1200,630);
  ctx.fillStyle = "#ffcb47";
  ctx.font = 'italic 900 54px "Exo 2",sans-serif';
  ctx.fillText("CANDLE CLASH", 66, 96);
  ctx.font = 'bold 35px "Oxanium Variable",sans-serif';
  ctx.fillStyle = "#fff";
  ctx.fillText(`${modeName(mode)} · ${mode === "live" ? "Devnet" : mode === "pulse" ? "MagicBlock" : l("Historical","Histórico")}`, 66, 160, 510);
  ctx.fillText(alias || l("Player", "Jugador"), 66, 285, 490);
  ctx.fillStyle = duel.winner === 2 ? "#ff7696" : "#32f3bd";
  ctx.font = 'bold 78px "Oxanium Variable",sans-serif';
  ctx.fillText(mode === "live" ? `${signedChips(chipNet(duel.stake, duel.winner))} cUSDC`
    : virtualDollars(virtualNet(mode, duel.winner)), 66, 373, 490);
  ctx.fillStyle = "#fff";
  ctx.font = 'bold 32px "Oxanium Variable",sans-serif';
  ctx.fillText(mode === "live" ? l("Net · Devnet test tokens", "Neto · Fichas de prueba de devnet")
    : l("Virtual dollars · No cash value", "Dólares virtuales · Sin valor real"), 66, 420, 490);
  ctx.fillText(`VS ${rival}`, 66, 480, 490);
  ctx.fillText(location.host, 66, 560, 490);
  arts.forEach((art, i) => {
    const x = 578 + i * 198;
    ctx.drawImage(art, x, 150, 185, 259);
    ctx.fillText(guardians[duel.cards_a[i].asset], x, 453, 180);
    const direction = duel.deck_a[i].direction;
    const changed = initial && initial[i].direction !== direction;
    ctx.fillStyle = direction > 0 ? "#32f3bd" : "#ff7696";
    ctx.fillText(changed ? (direction > 0 ? "SHORT → LONG" : "LONG → SHORT") :
      direction > 0 ? "▲ LONG" : "▼ SHORT", x, 500, 180);
    ctx.fillStyle = "#fff";
  });
  return new Promise<File>((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(new File([blob], "candle-clash.png", {type: "image/png"})) : reject()));
}

export function ShareResult({ duel, mode, rival, initial }: {duel:Duel; mode:Mode; rival:string; initial?:Pick[]}) {
  const {profile} = useProfile();
  const lang = getLang();
  const [error, setError] = useState(false);
  const [image, setImage] = useState<File>();
  useEffect(() => {
    let stale = false;
    makeCard(duel, mode, rival, profile.alias, initial).then(file => { if (!stale) setImage(file); }, () => setError(true));
    return () => { stale = true; };
  }, [duel.request_id, mode, rival, profile.alias, lang]);
  if (!image) return error ? <p>{l("Image unavailable", "Imagen no disponible")}</p> : null;
  const download = () => {
    const link = document.createElement("a");
    link.download = image.name;
    link.href = URL.createObjectURL(image);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  const share = navigator.canShare?.({ files: [image] }) && !error;
  return <>
    {share && <button className="btn" onClick={() => {
      navigator.share({files:[image], title:"Candle Clash"}).catch(e => {if (e.name !== "AbortError") setError(true);});
    }}><Share2 size={16}/>{l("Share result", "Compartir resultado")}</button>}
    <button className="btn" onClick={download}><Download size={16}/>{l("Save result card", "Guardar tarjeta de resultado")}</button>
  </>;
}
