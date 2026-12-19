import {
  DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer,
} from "three";
import { actor, model, type Actor } from "./rig";
import { exchange } from "./exchange";
import type { presentation } from "./show";
import { scenery } from "./scenery";
import type { Quality, View } from "./types";

export function preload(ids: number[]) {
  return Promise.allSettled(ids.map(model));
}

// Pool at most one idle context (the last cut-in or arena). Never accumulate
// contexts when repeatedly previewing a move, or leave a hidden RAF running.
let idle: WebGLRenderer | undefined;
let expiry: number;
function release(renderer: WebGLRenderer) {
  renderer.domElement.remove();
  renderer.renderLists.dispose();
  if (idle || renderer.getContext().isContextLost()) {
    renderer.dispose();
    renderer.forceContextLoss();
    return;
  }
  idle = renderer;
  expiry = window.setTimeout(() => {
    if (idle === renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
      idle = undefined;
    }
  }, 15000);
}

export function mount(host: HTMLElement, mode: Quality, read: () => View,
  ready: () => void, fail: () => void, present?: typeof presentation) {
  const initial = read();
  const lite = mode === "lite" || (mode === "auto" && (innerWidth < 650 || navigator.hardwareConcurrency <= 4));
  if (idle && (idle.getContext().isContextLost() || idle.getContext().getContextAttributes()?.antialias === lite)) {
    idle.dispose();
    idle.forceContextLoss();
    idle = undefined;
  }
  const renderer = idle ?? new WebGLRenderer({alpha:false, antialias:!lite, powerPreference:"default"});
  idle = undefined;
  clearTimeout(expiry);
  const canvas = renderer.domElement;
  for (const key of ["actors","fps","draws","triangles"]) delete canvas.dataset[key];
  const scene = new Scene();
  const camera = new PerspectiveCamera(28,1,.05,90);
  const key = new DirectionalLight(0xffe5cc, 2.45);
  const rim = new DirectionalLight(0x97dfff, 3.0);
  const fill = new HemisphereLight(0xe6efff,0xcb9bf4,1.65);
  key.position.set(2,4,5);
  rim.position.set(-2,3,-4);
  scene.add(key, rim, fill);
  const world = scenery(scene, initial.arena, lite);
  const show = "variant" in initial ? present!(scene,camera,initial,lite) : undefined;
  const fight = "ids" in initial ? undefined : exchange(scene,camera,lite);
  const actors: Actor[] = [];
  let poseTime = 0, celebration = 0, nextFrame = 0;
  const period = 1000 / (mode === "lite" || (!show && !fight) ? 30 : 60);
  let disposed = false, started = false, dirty = true, request = 0;
  let last = 0, first = 0, frames = 0, wanted = "";
  let inView = true, covered = !show && !!document.querySelector(".cinema");
  let scale = 1, slow = 0, fast = 0, resizePending = false;
  const pixels = lite ? 480000 : mode === "auto" ? 1100000 : 1800000;
  const ring = fight && host.closest(".brawl") ? host.parentElement?.querySelector<HTMLElement>(".stage-frame") : null;
  function wake() {
    if (!request && !disposed && inView && !covered && !document.hidden) request = requestAnimationFrame(frame);
  }
  function refresh() {
    dirty = true;
    wake();
  }
  function visibilityChanged() {
    if (!inView || covered || document.hidden) {
      cancelAnimationFrame(request);
      request = nextFrame = last = first = frames = 0;
    } else refresh();
  }
  // Cut-ins are body portals. Wake when the overlay leaves instead of polling
  // the DOM on every animation frame, including through the entire cut-in.
  const overlay = show ? undefined : new MutationObserver(() => {
    const next = !!document.querySelector(".cinema");
    if (next === covered) return;
    covered = next;
    visibilityChanged();
  });
  overlay?.observe(document.body, {childList:true});
  document.addEventListener("visibilitychange", visibilityChanged);
  const resize = () => {
    resizePending = false;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    if (ring?.clientWidth && ring.clientHeight) {
      // Exchange frames the fighters in the clear area. Extend that frustum
      // under the HUD and cards so the scenery still fills the entire canvas.
      camera.setViewOffset(ring.clientWidth, ring.clientHeight, -ring.offsetLeft, -ring.offsetTop, w, h);
    } else {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const dpr = scale * Math.min(devicePixelRatio || 1, lite ? 1.1 : mode === "auto" ? 1.5 : 2,
      Math.sqrt(pixels / (w*h)));
    const width = Math.round(w*dpr), height = Math.round(h*dpr);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    refresh();
  };
  const observer = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(entries => {
    // On a cold load, layout and scroll can both change before delivery.
    inView = entries[entries.length - 1].isIntersecting;
    visibilityChanged();
  });
  host.append(canvas);
  observer.observe(host);
  if (ring) observer.observe(ring);
  visibility.observe(host);
  resize();
  canvas.addEventListener("webglcontextlost", fail);
  let lastView: View | undefined;
  function cast(view: View) {
    if (lastView === view) return;
    lastView = view;
    const ids = "ids" in view ? view.ids : [view.ally,view.enemy];
    const ranks = "ids" in view ? view.ranks : [view.allyRank,view.enemyRank];
    const signature = ids.join(":") + "/" + (ranks ?? []).join(":");
    if (signature === wanted) return;
    wanted = signature;
    Promise.all(ids.map(model)).then(models => {
      if (disposed || signature !== wanted) return;
      for (const [i, source] of models.entries()) {
        const rank = ranks?.[i] ?? 0;
        if (actors[i]?.id === ids[i] && actors[i].rank === rank) continue;
        actors[i]?.dispose();
        actors[i] = actor(source, ids[i], rank);
        if (!show && !fight) {
          const win = "celebrate" in view && view.celebrate;
          actors[i].motion.play(win ? "win" : "idle", 2.4);
          actors[i].motion.update(win ? .85 : .35);
        }
        scene.add(actors[i].pivot);
      }
      canvas.dataset.actors = ids.join(",");
      refresh();
    }).catch(() => { if (!disposed && signature === wanted) fail(); });
  }
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  motion.addEventListener("change", refresh);
  function sample(now: number) {
    if (!first) { first = now; return; }
    if (++frames < 45) return;
    const fps = frames * 1000 / (now - first);
    canvas.dataset.fps = fps.toFixed(1);
    canvas.dataset.draws = String(renderer.info.render.calls);
    canvas.dataset.triangles = String(renderer.info.render.triangles);
    first = now;
    frames = 0;
    if (mode !== "auto") return;
    // One slow window can just be the first shader compile. Step down on
    // sustained pressure and recover slowly to avoid resizing every second.
    slow = fps < 54 ? slow + 1 : 0;
    fast = fps >= 59 ? fast + 1 : 0;
    const next = fps < 42 || slow >= 2 ? Math.max(.68, scale - .12)
      : fast >= 5 ? Math.min(1, scale + .06) : scale;
    if (next !== scale) {
      scale = next;
      fast = slow = 0;
      resizePending = true; // Resizing clears the canvas; do it before the next draw.
    }
  }
  let drawn: View | undefined;
  function frame(now: number) {
    request = 0;
    if (disposed) return;
    if (now + 1 < nextFrame) {
      wake();
      return;
    }
    nextFrame = (now - nextFrame >= period ? now : nextFrame) + period;
    try {
      const view = read(), battle = !("ids" in view);
      cast(view);
      if (!actors.length) return; // The model promise wakes the renderer.
      const reduced = motion.matches;
      if (!battle || !view.winner) celebration = 0;
      const frozen = battle && (!!view.paused || (!view.active && !view.winner) || celebration >= 2.5);
      const dt = last ? Math.min((now-last)/1000, show ? .16 : .08) : 0;
      last = now;
      const changed = battle && drawn && !("ids" in drawn) &&
        (view.winner !== drawn.winner || view.environment !== drawn.environment || view.alert !== drawn.alert);
      if (dirty || changed || (!frozen && !reduced)) {
        if (resizePending) resize();
        drawn = view;
        dirty = false;
        const elapsed = frozen || reduced ? 0 : dt;
        if (battle && view.winner) celebration += elapsed;
        world.update(reduced ? 1 : elapsed, battle ? view.environment : undefined, reduced);
        if (show) show.update(actors, now, reduced);
        else if (battle) {
          fight!.update(view,actors,elapsed,reduced);
          if (ring) {
            // Track the actual closing distance, keeping aerial and ranged
            // moves in frame and holding the camera still on pause.
            const gap = Math.abs(actors[0].pivot.position.x - actors[1].pivot.position.x);
            const close = Math.max(0, 2.1 - gap);
            const portrait = Math.max(0, Math.min(1, (1.5 - camera.aspect) * 2));
            const zoom = 1.05 + (reduced ? 0 : close * (.085 + portrait * .14));
            if (camera.zoom !== zoom) {
              camera.zoom = zoom;
              camera.updateProjectionMatrix();
            }
          }
        }
        else {
          poseTime += elapsed;
          actors[0].root.rotation.y = .34 + .32 * Math.sin(poseTime * .68);
          actors[0].motion.update(elapsed);
          camera.position.set(0,1.5,Math.max(5.68,4.05/camera.aspect));
          camera.lookAt(0,1,0);
        }
        renderer.render(scene,camera);
        if (!started) {
          started = true;
          ready();
        }
        if (!frozen && !reduced && battle && view.active) sample(now);
      }
      if (frozen || reduced) nextFrame = last = first = frames = 0;
      else wake();
    } catch (error) {
      console.warn("Arena unavailable", error);
      fail();
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(request);
    observer.disconnect();
    visibility.disconnect();
    overlay?.disconnect();
    document.removeEventListener("visibilitychange", visibilityChanged);
    motion.removeEventListener("change", refresh);
    canvas.removeEventListener("webglcontextlost", fail);
    actors.forEach(a => a.dispose());
    show?.dispose();
    fight?.dispose();
    world.dispose();
    scene.clear();
    release(renderer);
  }
  return { wake, dispose };
}
