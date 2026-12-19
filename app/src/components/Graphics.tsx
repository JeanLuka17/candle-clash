import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { local as l } from "./CardView";
import type { Quality, View } from "../three/types";
import "../styles/graphics.css";

const key = "candle-clash:graphics";
const modes: Quality[] = ["auto", "high", "lite", "2d"];
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const enabled = import.meta.env.VITE_COMBAT_3D !== "off" && typeof WebGL2RenderingContext !== "undefined";
let quality: Quality = enabled ? "auto" : "2d";
try {
  const saved = localStorage.getItem(key) as Quality;
  if (enabled && modes.includes(saved)) quality = saved;
} catch { /* temporary preference */ }
function change(value: Quality) {
  quality = value;
  try { localStorage.setItem(key, value); } catch { /* private browsing */ }
  listeners.forEach(fn => fn());
}
const snapshot = () => quality;
export const useQuality = () => useSyncExternalStore(subscribe, snapshot);
export const dimension = () => quality === "2d" ? "2D" : "3D";
export const useDimension = () => useSyncExternalStore(subscribe, dimension);

export function Graphics() {
  const selected = useQuality();
  return <label className="graphic-quality">
    {l("Graphics", "Gráficos")}
    <select value={selected} disabled={!enabled} onChange={e => change(e.target.value as Quality)}>
      <option value="auto">3D · Auto</option>
      <option value="high">3D · {l("High", "Alta")}</option>
      <option value="lite">3D · {l("Battery saver", "Ahorro")}</option>
      <option value="2d">2D · {l("Classic", "Clásico")}</option>
    </select>
  </label>;
}

// Warm only the selected models. Opening the landing page does not preload them.
export function warmUp(ids: number[]) {
  if (quality === "2d") return;
  void import("../three/view").then(({preload}) => preload(ids)).catch(() => {});
  void import("../three/show").catch(() => {});
}

export function Portrait({id, rank=0, arena=0, celebrate, children}: {
  id: number; rank?: number; arena?: number; celebrate?: boolean; children: React.ReactNode;
}) {
  const [ready, setReady] = useState(false);
  return <>
    <Viewport key={`${id}:${!!celebrate}`} view={{arena,ids:[id],ranks:[rank],celebrate}} ready={setReady}/>
    {!ready && children}
  </>;
}

/** Render one layer over the existing arena. CSS drops the SVG only after
 * the first draw succeeds, and restores it on import, model or context failure. */
export function Viewport({view, ready}: {view: View; ready: (ok: boolean) => void}) {
  const mode = useQuality();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(view);
  const renderer = useRef<ReturnType<typeof import("../three/view").mount>>();
  latest.current = view;
  const cinema = "variant" in view;
  const [state, setState] = useState("pending");
  useEffect(() => {
    let disposed = false;
    const release = () => {
      renderer.current?.dispose();
      renderer.current = undefined;
    };
    const status = (value: string) => {
      if (disposed) return;
      setState(value);
      ready(value === "ready");
    };
    status(mode === "2d" ? "off" : "pending");
    if (mode === "2d") return;
    const fail = () => { if (!disposed) { status("fallback"); release(); } };
    void Promise.all([import("../three/view"), cinema ? import("../three/show") : undefined]).then(([{mount},show]) => {
      if (disposed || !host.current) return;
      renderer.current = mount(host.current, mode, () => latest.current, () => status("ready"), fail, show?.presentation);
    }).catch(fail);
    return () => { disposed = true; release(); };
  }, [mode, ready, view.arena, cinema]);
  useEffect(() => { renderer.current?.wake(); }, [view]);
  return <div className="clash-viewport" aria-hidden data-state={state} ref={host}/>;
}
