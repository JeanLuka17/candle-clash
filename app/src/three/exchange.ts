import { MathUtils, Vector3, type PerspectiveCamera, type Scene } from "three";
import { playContact } from "../lib/fx";
import { contacts, strikes } from "./contact";
import type { Motion } from "./motion";
import type { Actor } from "./rig";
import type { BattleView } from "./types";

// This clock is purely theatrical. In particular, dropped frames can skip
// sparks but cannot skip a market sample, alter a cast or end a round.
const styles: Motion[][] = [
  ["dive","special","kick","rising"], ["rising","special","smash","cross"], ["special","dive","smash"],
  ["jab","special","combo","kick"], ["special","kick","dive"], ["special","cross","smash"],
  ["dive","special","cross","smash"], ["special","jab","kick"], ["rising","special","dive","cross"],
  ["smash","special","rising"], ["special","cross","kick"], ["kick","special","cross","dive"],
];
const smooth = MathUtils.smoothstep;
const {sin, PI} = Math;
const cues: Partial<Record<NonNullable<BattleView["action"]>["kind"], Motion>> = {
  boost:"rising", counter:"counter", power:"transform", ultimate:"ultimate", combo:"combo",
  turn:"dodge", invert:"dodge", shield:"block", guard:"block", freeze:"block", risk:"smash",
};

export function exchange(scene: Scene, camera: PerspectiveCamera, lite: boolean) {
  const sparks = contacts(scene, lite);
  const point = new Vector3(), other = new Vector3();
  let elapsed = 0, beat = -1, lastCast = -1, duration = 2.3, lastResult = -1;
  let attacker = 0, hits = 0, shake = 0, reach = 1.25;
  let attack: Motion = "jab", defend: Motion = "idle";
  let skill: NonNullable<BattleView["action"]>["kind"] | undefined;
  let actors: Actor[] = [];
  let resting = false;

  function begin(view: BattleView, command?: Motion) {
    elapsed = hits = 0;
    beat++;
    const parry = command === "dodge" || command === "block";
    attacker = command ? Number(parry) : beat % 2;
    const style = styles[actors[attacker].id];
    attack = command && !parry ? command : style[Math.floor(beat / 2) % style.length];
    if (command === "combo" && view.action?.partner !== undefined) attack = "synergy";
    const guarded = attacker === 1 && view.action && ["shield","guard","freeze"].includes(view.action.kind)
      && view.tick - view.action.frame < 5;
    defend = parry ? command : guarded ? "block" : command ? "idle"
      : beat % 7 === 4 ? "dodge" : beat % 4 === 1 ? "block" : "idle";
    skill = command || guarded ? view.action?.kind : undefined;
    sparks.reset();
    duration = command ? 1.62 : 2.15 + (beat % 3) * .12;
    reach = 1.24;
    actors[attacker].motion.play(attack, duration);
    actors[1-attacker].motion.play(defend === "idle" ? "walk" : defend, duration);
    resting = false;
  }

  function update(view: BattleView, team: Actor[], dt: number, reduced: boolean) {
    const swapped = team.some((m,i) => actors[i] !== m);
    if (swapped) actors = [...team];
    const changed = swapped || lastResult !== view.winner;
    lastResult = view.winner;
    if (view.winner || reduced) {
      if (changed || !resting) {
        sparks.reset();
        elapsed = shake = 0;
        for (const [i, actor] of actors.entries()) {
          const result = view.winner === 1 || view.winner === 2;
          actor.motion.play(result ? (i + 1 === view.winner ? "win" : "lose") : "idle", 2, reduced ? 0 : .12);
          if (reduced) actor.motion.update(result ? 1.8 : .28);
        }
        resting = true;
      }
    } else {
      // A cut-in can cover the arena on the exact input tick. Pick up the
      // cast once on return, without replaying old actions on a fresh mount.
      const loaded = actors[0].id === view.ally && actors[1].id === view.enemy;
      const command = loaded && view.action && view.action.frame > lastCast && (view.action.frame === view.tick ||
        (beat >= 0 && view.tick > view.action.frame && view.tick - view.action.frame <= 2))
        ? cues[view.action.kind] : undefined;
      if (loaded && view.action) lastCast = view.action.frame;
      if (changed || command || resting || elapsed >= duration) begin(view, command);
    }
    elapsed += dt;
    const t = Math.min(1, elapsed / duration);
    const multi = attack === "combo";
    const special = ["synergy","special","transform","ultimate"].includes(attack);
    const ranged = special;
    const approach = resting ? 0 : smooth(t,.08,.37) * (1 - smooth(t, multi ? .76 : .58, 1));
    const recoil = resting || defend === "block" || defend === "dodge" ? 0 :
      sin(PI * smooth(t, multi ? .74 : .4,.88));
    const heavy = attack === "counter" || attack === "smash" || special || beat % 9 === 3;
    const home = MathUtils.clamp(camera.aspect * .53, 1.07, 1.72);
    // Make space for the travelling summon, even on a narrow stage.
    const advance = ranged ? -approach * .48 : approach;
    const victimX = home - advance * (home - .66) + recoil * (heavy ? .42 : .25);
    const direction = attacker ? -1 : 1;
    const striker = actors[attacker], victim = actors[1 - attacker];
    for (const [i, actor] of actors.entries()) {
      const sign = i ? -1 : 1;
      actor.motion.update(dt);
      actor.pivot.position.x = resting ? -sign * home : actor === victim ? direction * victimX :
        -direction * (home * (1 - advance) + (reach - .66) * advance);
      actor.root.rotation.y = sign * (resting && view.winner === i + 1 ? .36 : 1.06 + .39 * approach);
      actor.charge(!resting && actor === striker && attack === "transform" ? approach : 0);
      actor.rim.material.opacity = view.alert && i ? .95 : .48 + approach * .34;
      actor.rim.material.color.setHex(view.alert && i ? 0xff2a53 : actor.color);
    }
    if (!resting && !ranged && hits === 0 && t > .275 && t <= .44) {
      const limb = attack === "kick" ? "Foot" : "Hand";
      striker.root.getObjectByName(limb+"L")!.getWorldPosition(point);
      striker.root.getObjectByName(limb+"R")!.getWorldPosition(other);
      // Close the gap using the actual reach of the animated rig, including
      // species-specific shoulder turns. Never use a hitbox for game scoring.
      const measured = Math.max(point.x * direction,other.x * direction) - striker.pivot.position.x * direction;
      const target = MathUtils.clamp(measured + (defend === "block" ? .6 : .36), 1.04, 1.6);
      const adjust = (target - reach) * smooth(t,.275,.4);
      reach += adjust;
      striker.pivot.position.x -= direction * adjust * approach;
    }
    let contact = false;
    if (!resting && t >= .16 && t < .85) {
      const strike = multi || !hits ? strikes[hits] : undefined;
      if (strike !== undefined && t >= strike) {
        hits++;
        const blocked = defend === "block";
        if (defend !== "dodge") {
          if (!blocked) {
            const reaction = multi && hits < 3 ? "hit" : attack === "counter" || beat % 9 === 3
              ? "fall" : heavy ? "stagger" : "hit";
            victim.motion.play(reaction, Math.max(.32, duration * (1 - t)), .045);
          }
          contact = true;
          playContact(striker.id, blocked ? "block" : heavy ? "heavy" : "hit");
          shake = heavy ? .038 : .016;
        }
      }
    }
    if (!resting) sparks.update({striker, victim, attack, defend, direction, t, heavy, ranged, skill, contact});
    const power = approach * (special ? 1 : heavy ? .52 : .28);
    shake *= Math.exp(-dt*16);
    const jump = attack === "ultimate" || attack === "dive" || attack === "transform" || attack === "rising";
    const lift = jump && !resting ? Math.sin(PI*smooth(t,.02,.78)) : 0;
    const distance = Math.max(view.environment ? 6.6 : 6.02, 9.15 / camera.aspect) - power * .48 + .58*lift;
    camera.position.set(direction * power * 1.26, 1.65 + shake * sin(elapsed*169) - power * .37, distance);
    camera.lookAt(0,1.14 + .11*lift,0);
  }
  return {update, dispose: sparks.dispose};
}
