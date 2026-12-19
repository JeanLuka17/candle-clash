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
  let last = 0, first = 0, frames = 0, previous = "", wanted = "";
  const maxRatio = Math.min(devicePixelRatio || 1, lite ? 1.1 : mode === "auto" ? 1.5 : 2);
  let ratio = maxRatio;
  const ring = fight && host.closest(".brawl") ? host.parentElement?.querySelector<HTMLElement>(".stage-frame") : null;
  const resize = () => {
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
    const dpr = Math.min(ratio, Math.sqrt((lite ? 480000 : 1800000) / (w*h)));
    renderer.setSize(Math.round(w*dpr), Math.round(h*dpr), false);
    dirty = true;
  };
  const observer = new ResizeObserver(resize);
  let inView = true;
  const visibility = new IntersectionObserver(entries => {
    // On a cold load, layout and scroll can both change before delivery.
    inView = entries[entries.length - 1].isIntersecting;
    if (inView) dirty = true;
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
      dirty = true;
    }).catch(() => { if (!disposed && signature === wanted) fail(); });
  }
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const refresh = () => { dirty = true; };
  motion.addEventListener("change", refresh);
  function frame(now: number) {
    if (disposed) return;
    if (now + 1 < nextFrame) {
      request = requestAnimationFrame(frame);
      return;
    }
    nextFrame = (now - nextFrame >= period ? now : nextFrame) + period;
    try {
      const view = read(), battle = !("ids" in view);
      cast(view);
      const reduced = motion.matches;
      if (!battle || !view.winner) celebration = 0;
      const frozen = battle && (!!view.paused || (!view.active && !view.winner) || celebration >= 2.5);
      const covered = (started && !inView) || document.hidden || (!show && !!document.querySelector(".cinema"));
      const stamp = battle ? `${view.winner}:${view.environment}:${view.alert}:${view.tick}:${frozen}` : "show";
      const dt = last ? Math.min((now-last)/1000, show ? .16 : .08) : 0;
      last = now;
      if (actors.length && !covered && (dirty || stamp !== previous || (!frozen && !reduced))) {
        previous = stamp;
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
            const zoom = 1.05 + (reduced ? 0 : Math.max(0, 2.1 - gap) * .085);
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
          first = now;
          ready();
        }
        if (!frozen && !reduced && battle && view.active && ++frames >= 45) {
          const fps = frames * 1000 / (now - first);
          canvas.dataset.fps = fps.toFixed(1);
          canvas.dataset.draws = String(renderer.info.render.calls);
          canvas.dataset.triangles = String(renderer.info.render.triangles);
          if (mode === "auto") {
            const next = fps < 46 ? Math.max(.65, ratio*.8) : fps > 57 ? Math.min(maxRatio,ratio+.05) : ratio;
            if (next !== ratio) { ratio = next; resize(); }
          }
          first = now;
          frames = 0;
        }
      } else if (covered || frozen || reduced) {
        first = now;
        frames = 0;
      }
      request = requestAnimationFrame(frame);
    } catch (error) {
      console.warn("Arena unavailable", error);
      fail();
    }
  }
  request = requestAnimationFrame(frame);
  return () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(request);
    observer.disconnect();
    visibility.disconnect();
    motion.removeEventListener("change", refresh);
    canvas.removeEventListener("webglcontextlost", fail);
    actors.forEach(a => a.dispose());
    show?.dispose();
    fight?.dispose();
    world.dispose();
    scene.clear();
    release(renderer);
  };
}
