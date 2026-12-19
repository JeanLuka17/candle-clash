import { Link2, Zap } from "lucide-react";
import { ASSETS } from "../lib/config";
import { getLang } from "../lib/i18n";
import { synergies, synergy, synergyEffect } from "../lib/synergies";
import { comboRules } from "../lib/tactics";
import { local as l } from "./CardView";
import "../styles/synergies.css";

function PairTitle({reason}: {reason?:string}) {
  return <span className="pair-title">
    <Link2 size={17} aria-hidden/>{l("Synergies","Sinergias")}
    <b aria-label={l(`${comboRules.cost} energy, ${comboRules.seconds} seconds`,`${comboRules.cost} de energía, ${comboRules.seconds} segundos`)}>
      <Zap size={13} fill="currentColor" aria-hidden/>{comboRules.cost} · {comboRules.seconds} s
    </b>
    {reason ? <span className="tactic-lock">{reason}</span> : <span>{l("Max 2.5 pts/card","Máx. 2,5 pts/carta")}</span>}
  </span>;
}

export function SynergyList({assets, guide = false}: {assets:number[]; guide?:boolean}) {
  const es = getLang() === "es";
  const inDeck = (p: typeof synergies[number]) => assets.includes(p.a) && assets.includes(p.b);
  const pairs = guide ? synergies : synergies.filter(inDeck);
  return <div className="pair-list">
    <PairTitle/>
    <p>{l("Select a card → More → tap its partner. Different coins only.",
      "Elige una carta → Más → toca su pareja. Solo monedas distintas.")}</p>
    {guide && <p>{l(
      `Only the pair gets the bonus, up to 2.5 pts per card on new net gains or losses. No positive scores needed. Shares a ${comboRules.cooldown} s cooldown with team Combo. ★ In your deck.`,
      `Solo la pareja recibe el extra, hasta 2,5 pts por carta sobre las nuevas ganancias o pérdidas netas. No necesitas ir en positivo. Comparte ${comboRules.cooldown} s de recarga con Combo de equipo. ★ En tu mazo.`)}</p>}
    <ul>{pairs.map(p => <li key={p.en}>
      <strong>{guide && inDeck(p) && "★ "}{ASSETS[p.a]} + {ASSETS[p.b]}</strong>
      <b>{es ? p.es : p.en}</b>
      <span>{synergyEffect(p,es)}</span>
    </li>)}</ul>
  </div>;
}

export function PairKeys({assets, slot, reason, cast}: {
  assets:number[]; slot:number; reason:string; cast:(partner:number)=>void;
}) {
  const es = getLang() === "es";
  return <div className="pair-keys" role="group" aria-label={l("Synergies","Sinergias")}>
    <PairTitle reason={reason}/>
    {assets.map((asset,partner) => {
      const p = synergy(assets[slot],asset);
      if (!p) return null;
      const duplicate = assets.indexOf(asset) !== assets.lastIndexOf(asset);
      return <button type="button" key={partner} className="tactic-key" data-skill="combo" data-partner={partner}
        disabled={!!reason} onClick={() => cast(partner)}>
        <strong>+ {ASSETS[asset]}{duplicate && ` #${partner+1}`} · {es ? p.es : p.en}</strong>
        <span className="tactic-hint">{synergyEffect(p,es)}</span>
      </button>;
    })}
  </div>;
}
