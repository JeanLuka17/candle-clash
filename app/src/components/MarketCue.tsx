import { useEffect, useRef } from "react";
import { ArrowDownRight, ArrowUpRight, CloudLightning, Repeat2, Snowflake } from "lucide-react";
import { getLang } from "../lib/i18n";
import { marketEffect, marketLabel, type MarketEvent } from "../lib/marketEvents";
import { playSkill } from "../lib/fx";
import { local as l } from "./CardView";

const glyphs = { bull: ArrowUpRight, bear: ArrowDownRight, freeze: Snowflake, storm: CloudLightning, reversal: Repeat2 };
const meaning = {
  bull: ["Prices climbing", "Precios en ascenso"],
  bear: ["Prices falling", "Precios en descenso"],
  storm: ["Sharp price swings", "Cambios bruscos de precio"],
  freeze: ["Very little movement", "Precios casi sin cambios"],
  reversal: ["Trend switched direction", "La tendencia cambió de dirección"],
};

export function MarketCue({event, frame, tactical, active}: {
  event: MarketEvent; frame: number; tactical: boolean; active: boolean;
}) {
  const {kind, start, end} = event;
  const es = getLang() === "es";
  const pending = frame < start;
  const Icon = glyphs[kind];
  const played = useRef(-1);
  useEffect(() => {
    if (active && played.current !== start) {
      played.current = start;
      playSkill(`market-${kind}`);
    }
  }, [active, start, kind]);
  return <aside className="market-cue" data-kind={kind} data-pending={pending} role="status">
    <b><Icon size={15} aria-hidden/>{marketLabel(kind,es)}
      <span aria-hidden>{pending ? l("in ","en ") + (start-frame) : (end-frame)}s</span>
    </b>
    <span>{tactical ? marketEffect(kind,es) : `${meaning[kind][es?1:0]} · ${l("Info only","Solo aviso")}`}</span>
  </aside>;
}
