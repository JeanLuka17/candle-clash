import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { describe } from "../lib/tactics";
import { ASSETS } from "../lib/config";
import { playSkill } from "../lib/fx";
import { getLang } from "../lib/i18n";
import { local as l } from "./CardView";
import { arenas, fighterArt, fighters } from "./FighterStage";
import { StageScenery } from "./StageScenery";
import { SynergyList } from "./Synergies";
import { Portrait } from "./Graphics";

export function FighterSetup({assets, skins, arena, setArena, styleCard}: {
  assets: number[]; skins: number[]; arena: number;
  setArena: (n:number) => void; styleCard?: (slot:number, rank:number) => void;
}) {
  const [slot, select] = useState(0);
  const id = assets[slot];
  const styles = [l("Classic","Clásico"),l("Steel","Acero"),l("Storm","Tormenta"),l("Gold","Oro"),l("Inferno","Infernal")];
  return <section className="fighter-setup">
    <div className="stage-select">
      <Portrait id={id} rank={skins[slot]} arena={arena}>
        <StageScenery arena={arena} paused={false}/>
        <img className="fighter-skin" data-rank={skins[slot]} src={fighterArt(id)} alt={fighters[id]} key={id}/>
      </Portrait>
      <div>
        <button aria-label={l("Previous arena","Escenario anterior")} onClick={() => setArena((arena+5)%6)}><ChevronLeft/></button>
        <b>{arenas[arena]}</b>
        <button aria-label={l("Next arena","Escenario siguiente")} onClick={() => setArena((arena+1)%6)}><ChevronRight/></button>
      </div>
    </div>
    <div>
      <h3>{l("Your team","Tu equipo")}</h3>
      <p>{l("Each coin has its own guardian and ultimate.", "Cada moneda tiene su propio guardián y definitiva.")}</p>
      <div className="assign-card">
        {assets.map((n,i) => <button key={i} aria-pressed={slot===i} onClick={() => select(i)}>
          {ASSETS[n]}<small>{fighters[n]}</small>
        </button>)}
      </div>
      {styleCard && <>
        <div className="skin-picker" role="group" aria-label={l("Appearance","Apariencia")}>
          {styles.map((name,rank) => <button key={rank} aria-label={`${fighters[id]} · ${name}`} title={name}
            aria-pressed={rank===skins[slot]} onClick={() => { styleCard(slot,rank); playSkill("swap"); }}>
            <img className="fighter-skin" data-rank={rank} src={fighterArt(id)} alt=""/>
          </button>)}
        </div>
        <small>{l("Style","Estilo")}: {styles[skins[slot]]} · {l("Cosmetic only","Solo cambia la apariencia")}</small>
      </>}
      <p><b>{fighters[id]} · {l("Ultimate","Definitiva")}</b> {describe("ultimate",id,getLang()==="es")}</p>
    </div>
    <SynergyList assets={assets}/>
  </section>;
}
