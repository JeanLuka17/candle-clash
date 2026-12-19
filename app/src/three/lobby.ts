import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Group } from "three";
import { actor, type Actor } from "./rig";
import type { Quality } from "./types";

export { model } from "./rig";

// A transparent portrait lets the 3D rig and the SVG fallback share one skyline
// and energy platform. Keep one WebGL context while swapping models and skins.
export function createPortrait(host: HTMLElement, quality: Quality, fail: () => void) {
  const lite = quality === "lite" || (quality === "auto" && (innerWidth < 650 || navigator.hardwareConcurrency <= 4));
  const renderer = new WebGLRenderer({alpha:true, antialias:!lite});
  const canvas = renderer.domElement;
  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, .1, 25);
  const key = new DirectionalLight(0xffebe1, 2.7);
  const rim = new DirectionalLight(0x69edff, 4.5);
  const edge = new DirectionalLight(0xff6dbb, 3.3);
  key.position.set(3, 5, 4);
  rim.position.set(-3, 2, -3);
  edge.position.set(3, 2, -2);
  scene.add(key, rim, edge, new HemisphereLight(0xd6eaff, 0x9371ff, 1.7));
  camera.position.set(0, 1.22, 5.35);
  camera.lookAt(0, 1, 0);
  let fighter: Actor | undefined;
  let frame = 0, last = 0, time = 0, angle = 0, target = 0;
  let visible = true, paused = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  function draw(now = performance.now()) {
    cancelAnimationFrame(frame);
    if (!fighter || !visible || document.hidden) return;
    try {
      const still = motion.matches || paused;
      const dt = still ? 0 : Math.min(.08, (now - last) / 1000);
      if (still || dt >= (lite ? .049 : .032)) {
        last = now;
        time += dt;
        angle += (target - angle) * (still ? 1 : 1 - Math.exp(-dt * 15));
        fighter.root.rotation.y = .32 + angle + .12 * Math.sin(time * .77);
        fighter.motion.update(dt);
        renderer.render(scene, camera);
      }
      if (!still) frame = requestAnimationFrame(draw);
    } catch { fail(); }
  }
  const refresh = () => { last = 0; draw(); };
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const scale = Math.min(devicePixelRatio, lite ? 1 : quality === "high" ? 2 : 1.5);
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
    refresh();
  });
  const visibility = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    refresh();
  });
  host.append(canvas);
  resize.observe(host);
  visibility.observe(host);
  canvas.addEventListener("webglcontextlost", fail);
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  return {
    show(source: Group, id: number, rank: number) {
      if (id !== fighter?.id) angle = target = 0;
      fighter?.dispose();
      fighter = actor(source, id, rank);
      fighter.motion.play("idle", 2.6);
      fighter.motion.update(.38);
      scene.add(fighter.pivot);
      refresh();
    },
    turn(radians: number) {
      target += radians;
      if (motion.matches || paused) refresh();
    },
    pause(value: boolean) {
      paused = value;
      refresh();
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      canvas.removeEventListener("webglcontextlost", fail);
      document.removeEventListener("visibilitychange", refresh);
      motion.removeEventListener("change", refresh);
      fighter?.dispose();
      fighter = undefined;
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
