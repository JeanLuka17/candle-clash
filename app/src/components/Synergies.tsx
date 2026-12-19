import { Link2, Zap } from "lucide-react";
import { ASSETS } from "../lib/config";
import { getLang } from "../lib/i18n";
import { synergies, synergy, synergyEffect } from "../lib/synergies";
import { comboRules } from "../lib/tactics";
import { local as l } from "./CardView";
import "../styles/synergies.css";

function PairTitle() {
  return <span className="pair-title">
    <Link2 size={17} aria-hidden/>{l("Synergies","Sinergias")}
    <b aria-label={l(`${comboRules.cost} energy, ${comboRules.seconds} seconds`,`${comboRules.cost} de energía, ${comboRules.seconds} segundos`)}>
      <Zap size={13} fill="currentColor" aria-hidden/>{comboRules.cost} · {comboRules.seconds} s
    </b>
    <span>{l("Max 2.5 pts/card","Máx. 2,5 pts/carta")}</span>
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

export function pairOptions(assets:number[], slot:number) {
  const es = getLang() === "es";
  return assets.flatMap((asset,partner) => {
    const p = synergy(assets[slot],asset);
    if (!p) return [];
    const duplicate = assets.indexOf(asset) !== assets.lastIndexOf(asset);
    const label = `+ ${ASSETS[asset]}${duplicate ? ` #${partner+1}` : ""}`;
    const hint = [es ? p.es : p.en, synergyEffect(p,es), `${comboRules.seconds} s`,
      l("Max 2.5 pts/card","Máx. 2,5 pts/carta")].join(" · ");
    return [{partner, label, hint, coin: ASSETS[asset]}];
  });
}
