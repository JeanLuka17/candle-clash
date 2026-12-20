import { MathUtils, type PerspectiveCamera, type Scene } from "three";
import { spectacle } from "./spectacle";
import type { Motion } from "./motion";
import type { Actor } from "./rig";
import type { Show } from "./types";

// The four clips in each row correspond to attacks[] in lib/moves. The
// cinematic layer owns its camera; the lateral gameplay camera never moves away.
const signatures: Motion[][] = [
  ["cross","special","dive","ultimate"], ["smash","special","rising","ultimate"],
  ["special","rising","dive","ultimate"], ["kick","smash","dive","combo"],
  ["cross","special","rising","transform"], ["cross","transform","special","ultimate"],
  ["dive","special","smash","ultimate"], ["jab","cross","special","combo"],
  ["combo","smash","dive","ultimate"], ["smash","rising","special","ultimate"],
  ["kick","jab","transform","ultimate"], ["special","dive","cross","transform"],
];

export function presentation(scene: Scene, camera: PerspectiveCamera, view: Show, lite: boolean) {
  const {ids, variant, synergy} = view;
  const vfx = spectacle(scene, ids, variant, lite, !!synergy);
  const group = ids.length > 1;
  const win = !group && variant === 4;
  const turn = view.rival ? -1 : 1;
  const duration = view.duration / 1000;
  let time = 0;
  function update(actors: Actor[], now: number, reduced: boolean) {
    if (!time) for (const a of actors) {
      const clip = group ? "synergy" : win ? "win" : signatures[a.id][variant];
      a.motion.play(clip, duration, 0);
    }
    // Align to the cut-in's audio/title clock even when the GLB arrived late.
    const target = reduced ? duration * .43 : Math.max(0, (now - view.startedAt) / 1000);
    const dt = target - time;
    time = target;
    const p = Math.min(1, time / duration);
    const anticipation = Math.sin(Math.PI * MathUtils.smoothstep(p,0,.32));
    const launch = MathUtils.smoothstep(p,.24,.4) * (1 - MathUtils.smoothstep(p,.56,1));
    const arc = MathUtils.smoothstep(p,0,.85) - .5;
    for (const [i, a] of actors.entries()) {
      const flank = i - (actors.length - 1) / 2;
      a.pivot.position.set(flank * (1.52 + anticipation*.28 - launch*.2), 0, launch*.35 - Math.abs(flank)*.2);
      a.root.rotation.y = group ? -.35 * flank : turn * (.32 + .48 * arc - .25*launch);
      a.motion.update(dt);
      a.charge(!group && signatures[a.id][variant] === "transform" ? MathUtils.smoothstep(p,.26,.54) : 0);
    }
    vfx.update(p);
    const orbit = turn * arc * (group ? .3 : win ? 1.18 : .86);
    // Frame shoulders as well as faces in portrait. At 28° one world unit
    // of horizontal span needs about 2 / aspect units of camera distance.
    const span = 1.83 + (1.56 + anticipation*.2 - launch*.15)*(actors.length-1);
    const distance = Math.max((win ? 6.25 : 6.8) - .72*launch,
      span / (2 * Math.tan(camera.fov * Math.PI/360) * camera.aspect) + .38);
    camera.position.set(Math.sin(orbit) * distance, 1.93 - launch*.84 - .75*arc, Math.cos(orbit)*distance);
    camera.lookAt(0,.99 - Math.max(0,distance-6)*.033,0);
  }
  return {update, dispose: vfx.dispose};
}
