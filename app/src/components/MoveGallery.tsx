import { useEffect, useState, type CSSProperties } from "react";
import { Portrait, warmUp } from "./Graphics";
import { CirclePlay, Crown, Link2, Sparkles } from "lucide-react";
import { attacks, COMBO, comboActors, comboVariant, NEXUS, TRIPLE, VICTORY, type Shot } from "../lib/moves";
import { synergies, synergyEffect } from "../lib/synergies";
import { getLang } from "../lib/i18n";
import { local as l } from "./CardView";
import { actorArt, actors, Cinematic, palette } from "./Cinematic";

const roster = [...actors.keys()].filter(id => id !== NEXUS && id !== COMBO).concat(NEXUS, COMBO);

export function MoveGallery() {
  const [asset, select] = useState(0);
  const [shot, play] = useState<Shot>();
  const es = getLang() === "es";
  useEffect(() => {
    warmUp(asset === COMBO ? [0,1,2,3,4] : [asset > COMBO ? asset-1 : asset]);
  }, [asset]);
  return <section className="arc-panel move-gallery" style={{"--tone":palette[asset]} as CSSProperties}>
    <p>{l("Choose a guardian, then play a move. Attacks celebrate points already scored.",
      "Elige un guardián y toca un ataque para verlo. Los ataques celebran los puntos que ya ganaste.")}</p>
    <div className="gallery-roster">{roster.map(i => <button key={i}
      aria-pressed={asset === i} onClick={() => select(i)}>
      {i === COMBO ? <Sparkles/> : <img src={actorArt(i)} alt=""/>}{actors[i]}
    </button>)}</div>
    <div className={asset === COMBO ? "gallery-combos" : "gallery-body"}>
      {asset !== COMBO && <div className="gallery-poster">
          <Portrait id={asset > COMBO ? asset-1 : asset} arena={asset === NEXUS ? 5 : 0}>
            <img src={actorArt(asset)} alt=""/>
          </Portrait>
        <strong>{actors[asset]}</strong>
      </div>}
      <div className="gallery-list">{attacks[asset].map((name, variant) => {
        const victory = asset !== COMBO && variant === VICTORY;
        return <button key={name} disabled={!!shot} onClick={() => play({
          asset, variant, cards: [], rival: asset === NEXUS, duration: victory ? 2500 : 1800,
        })}>
          {victory ? <Crown/> : <span>{String(variant+1).padStart(2,"0")}</span>}
          {asset === COMBO ? <div>{name}<small>{variant === TRIPLE ? l("Any three guardians","Tres guardianes cualesquiera")
            : comboActors[variant].map(id => actors[id]).join(" × ")}</small></div>
            : asset === 0 && victory ? l(name,"Renacimiento") : name}<CirclePlay/>
        </button>;
      })}</div>
      {asset === COMBO && <>
        <h3>{l("Guardian synergies", "Sinergias de guardianes")}</h3>
        <p>{l("In Arcade, select a card, open More and choose a partner.",
          "En Arcade elige una carta, abre Más y toca su pareja.")}</p>
        <div className="gallery-list gallery-pairs">{synergies.map(pair => {
          const { a, b } = pair;
          const name = es ? pair.es : pair.en;
          return <button key={pair.en} disabled={!!shot} onClick={() => play({
            asset: COMBO, variant: comboVariant([a,b]), cards: [], previewPair: [a,b],
            rival: false, duration: 2000, synergy: name,
          })}>
            <Link2 aria-hidden/><div>{name}<small>{actors[a]} × {actors[b]}</small>
              <small>{synergyEffect(pair,es)}</small></div><CirclePlay aria-hidden/>
          </button>;
        })}</div>
      </>}
    </div>
    {shot && <Cinematic shot={shot} close={() => play(undefined)}/>}
  </section>;
}
