import { useState, type CSSProperties } from "react";
import { CirclePlay, Crown, Sparkles } from "lucide-react";
import { attacks, COMBO, comboActors, NEXUS, TRIPLE, VICTORY, type Shot } from "../lib/moves";
import { local as l } from "./CardView";
import { actorArt, actors, Cinematic, palette } from "./Cinematic";

const roster = [...actors.keys()].filter(id => id !== NEXUS && id !== COMBO).concat(NEXUS, COMBO);

export function MoveGallery() {
  const [asset, select] = useState(0);
  const [shot, play] = useState<Shot>();
  return <section className="arc-panel move-gallery" style={{"--tone":palette[asset]} as CSSProperties}>
    <p>{l("Choose a guardian, then play a move. Attacks celebrate points already scored.",
      "Elige un guardián y toca un ataque para verlo. Los ataques celebran los puntos que ya ganaste.")}</p>
    <div className="gallery-roster">{roster.map(i => <button key={i}
      aria-pressed={asset === i} onClick={() => select(i)}>
      {i === COMBO ? <Sparkles/> : <img src={actorArt(i)} alt=""/>}{actors[i]}
    </button>)}</div>
    <div className={asset === COMBO ? "gallery-combos" : "gallery-body"}>
      {asset !== COMBO && <div className="gallery-poster">
        <img src={actorArt(asset)} alt=""/>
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
    </div>
    {shot && <Cinematic shot={shot} close={() => play(undefined)}/>}
  </section>;
}
