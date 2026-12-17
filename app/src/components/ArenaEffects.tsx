import { useEffect, useRef, useState } from "react";
import { reducedMotion, setArenaMusicScene } from "../lib/fx";
import { local as l } from "./CardView";

const colors = ["#ff6a17", "#ffcf37", "#89dfff", "#ff9a48", "#83ff71"];
const paths = [
  "M0 0 Q-40 -50 -101 -43 Q-74 13 -20 8 Q-57 8 -65 23 Q-19 35 0 14 Q19 35 65 23 Q57 8 20 8 Q74 13 101 -43 Q40 -50 0 0",
  "M-47 -48 Q-65 5 -25 13 L0 49 L25 13 Q65 5 47 -48 Q39 -3 0 -17 Q-39 -3 -47 -48",
  "M13 -56 L-30 9 H-5 L-18 58 L36 -17 H9 Z",
  "M-65 -8 L20 -23 L51 0 L20 22 L-68 8 L23 4 L33 0 L21 -5 Z",
  "M0 -50 C-2 -33 -38 -11 -38 11 A38 38 0 0 0 38 11 C38 -11 2 -33 0 -50",
];

/** One transient SVG per hit, in board coordinates (vertical or horizontal).
 * Limit simultaneous effects on small screens and remove even on cancellation. */
export function launchAttack(slot: Element, asset: number, rival: boolean, index: number) {
  const board = slot.closest<HTMLElement>(".battle-board");
  const enemy = board?.querySelectorAll(".battle-deck")[rival ? 0 : 1]?.children[index];
  if (!board || !enemy || board.querySelector(".attack") || reducedMotion()) return;
  const area = board.getBoundingClientRect();
  const from = slot.getBoundingClientRect(), to = enemy.getBoundingClientRect();
  const x = from.left - area.left + from.width / 2;
  const y = from.top - area.top + from.height * .33;
  const dx = to.left - from.left, dy = to.top - from.top;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden","true");
  svg.setAttribute("class","attack");
  svg.setAttribute("viewBox","-106 -106 212 212");
  svg.style.color = colors[asset];
  svg.style.left = `${x}px`;
  svg.style.top = `${y}px`;
  const mark = document.createElementNS(svg.namespaceURI,"path");
  mark.setAttribute("d", paths[asset]);
  mark.setAttribute("fill","currentColor");
  mark.setAttribute("stroke","white");
  mark.setAttribute("stroke-width","4");
  if (asset === 3) mark.setAttribute("transform",`rotate(${Math.atan2(dy,dx)*180/Math.PI})`);
  svg.append(mark);
  board.append(svg);
  const anim = svg.animate([
    {transform:"translate(-50%,-50%) scale(.2)",opacity:0},
    {transform:"translate(-50%,-50%) scale(1.2)",opacity:1,offset:.24},
    {transform:`translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.75)`,opacity:1,offset:.8},
    {transform:`translate(-50%,-50%) translate(${dx}px,${dy}px) scale(1.65)`,opacity:0},
  ], {duration:620,easing:"ease-in-out"});
  anim.onfinish = anim.oncancel = () => svg.remove();
  const sparks = area.width < 600 ? 4 : 9;
  for (let i = 0; i < sparks; i++) {
    const spark = document.createElementNS("http://www.w3.org/2000/svg","circle");
    spark.setAttribute("r",asset === 4 ? "12" : "5");
    spark.setAttribute("fill",i % 2 ? "white" : "currentColor");
    svg.append(spark);
    spark.animate([{transform:"scale(0)"},{transform:`rotate(${360*i/sparks}deg) translateX(90px)`, opacity:0}],{duration:360,delay:250});
  }
}

export function ArenaEffects({ active, paused, left, remaining, lead, perfect, comeback, done, watch, boss, outcome }: {
  active: boolean; left: number; remaining: number; lead: number; perfect: boolean; comeback: boolean; done: boolean; watch?: boolean;
  boss?: boolean; outcome?: "win" | "lose"; paused?: boolean;
}) {
  const prev = useRef(0);
  const [flash, setFlash] = useState(0);
  const lastFlash = useRef(-Infinity);
  const clutch = left <= 10;
  const [intro] = useState(active && left >= 59 && !reducedMotion());
  const music = outcome ?? (active || paused ? (clutch ? "clutch" : boss ? "boss" : "battle") : undefined);
  useEffect(() => { setArenaMusicScene(music); }, [music]);
  useEffect(() => () => setArenaMusicScene(), []);
  useEffect(() => {
    if (!active || !lead) return;
    if (prev.current && lead !== prev.current && performance.now() - lastFlash.current > 1400) {
      setFlash(n => n + 1);
      lastFlash.current = performance.now();
    }
    prev.current = lead;
  }, [active, lead]);
  return <>
    {intro && left >= 54 && <span className="fight-intro" aria-hidden><b>3</b><b>2</b><b>1</b><b>CLASH!</b></span>}
    {active && remaining <= 3 && <span className="final-beat" key={`beat:${remaining}`} aria-hidden>{remaining}</span>}
    {active && !!flash && <span className="lead-wave" key={`wave:${flash}`} data-lead={lead} aria-hidden/>}
    {!watch && done && (perfect || comeback) && <div className="battle-awards">
      {comeback && <strong>{l("Comeback!", "¡Remontada!")}</strong>}
      {perfect && <strong>{l("Perfect call", "Predicción perfecta")}</strong>}
    </div>}
  </>;
}
