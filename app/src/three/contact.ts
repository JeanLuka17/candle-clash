import {
  AdditiveBlending, Color, DoubleSide, MathUtils, Mesh, PlaneGeometry, PointLight,
  ShaderMaterial, Vector3, type Scene,
} from "three";
import type { Actor } from "./rig";
import type { Motion } from "./motion";
import type { BattleView } from "./types";
import { stagePulse } from "./scenery";
import { colors, energy, gem } from "./spectacle";
import { powers } from "./powers";

type Frame = {
  striker: Actor; victim: Actor; attack: Motion; defend: Motion;
  direction: number; t: number; heavy: boolean; ranged: boolean;
  skill?: NonNullable<BattleView["action"]>["kind"]; contact: boolean;
};

const { sin, cos, PI, min, max } = Math;
const smooth = MathUtils.smoothstep, tau = 2*PI, white = 0xfffae8;
export const strikes = [.4,.57,.74];

// One small camera-facing falloff, bounded to the energy source. No bloom
// render target, screen-space filter, asset fetch or full-screen flash.
function glare() {
  const material = new ShaderMaterial({
    uniforms: { hue: {value: new Color()}, strength: {value: 0}, radius: {value: 1}, flare: {value: 0} },
    depthWrite: false, transparent: true, blending: AdditiveBlending, toneMapped: false, side: DoubleSide,
    vertexShader: `
      uniform float radius;
      varying vec2 p;
      void main() {
        p = position.xy*2.;
        vec4 center = modelViewMatrix[3];
        center.xy += p*radius;
        gl_Position = projectionMatrix*center;
      }`,
    fragmentShader: `
      uniform vec3 hue;
      uniform float strength, flare;
      varying vec2 p;
      void main() {
        float d = max(0.,1.-length(p));
        float star = max(0.,1.-abs(p.y)*43.) * flare;
        gl_FragColor = vec4(hue+star*.35,strength*d*d*(d+.86*star));
        #include <colorspace_fragment>
      }`,
  });
  material.forceSinglePass = true;
  const mesh = new Mesh(new PlaneGeometry(1,1),material);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  function light(p: Vector3, color: number, radius: number, alpha: number, flare: number) {
    mesh.visible = alpha > .01;
    mesh.position.copy(p);
    mesh.position.z += .045;
    material.uniforms.hue.value.setHex(color);
    material.uniforms.strength.value = alpha;
    material.uniforms.radius.value = radius;
    material.uniforms.flare.value = flare;
  }
  return {mesh, light};
}

/** Only consumes the visual exchange clock. A pause stops the simulation,
 * and a reduced-motion pose, winner or actor change clears it synchronously. */
export function contacts(scene: Scene, lite: boolean) {
  const fx = energy(scene,lite), {root, stroke, body, at} = fx;
  const {ring, summon, aftermath, finisher} = powers(fx,lite);
  const {mesh, light} = glare();
  const flash = new PointLight(0xffffff,0,2.8);
  const pulse = stagePulse(scene);
  root.name = "Fighter powers";
  root.add(mesh);
  if (!lite) scene.add(flash);
  const hand = new Vector3(), other = new Vector3(), tip = new Vector3();
  const end = new Vector3(), hit = new Vector3();
  const arc = lite ? 10 : 17, circle = 2*arc;
  // A time window, not a fixed number of rendered frames. The bone trail
  // spans the same amount of the swing at 30, 60, or a lower adaptive FPS.
  const history = Array.from({length: 16}, () => ({p: new Vector3(), t: -1}));
  let lastHit = -1, lastSwing = -1, samples = 0;
  function reset() {
    root.visible = false;
    flash.intensity = pulse.wave.w = samples = 0;
    lastHit = lastSwing = -1;
  }

  function trail(t: number, alpha: number, width: number, color: number, accent: number) {
    if (!samples || history[0].t !== t) {
      const oldest = history.pop()!;
      oldest.p.copy(tip);
      oldest.t = t;
      history.unshift(oldest);
      samples = min(samples+1,history.length);
    }
    if (samples < 2 || alpha < .01) return;
    const span = .094;
    while (samples > 2 && t-history[samples-2].t > span) samples--;
    if (history[0].p.distanceToSquared(history[samples-1].p) < .0001) return;
    for (let j=0; j<2; j++) {
      stroke(j ? accent : color,alpha,samples-1,(_,i) => {
        const {p,t:time} = history[i];
        const taper = 1-smooth(t-time,0,span);
        return at(p.x,p.y+j*width*.47,p.z+.045,width*taper*(j ? .33 : 1));
      });
    }
  }

  // A crescent starts at the actual striking limb and wraps past the near
  // shoulder. This keeps even a back-hand blow readable in the side view.
  function sweep(attack: Motion, swing: number, t: number, a: number, b: number, alpha: number) {
    const up = attack === "rising" || attack === "kick", down = attack === "smash" || attack === "dive";
    const slash = up || down;
    const drive = smooth(t,strikes[swing]-(swing ? .09 : .18),strikes[swing]+.04);
    const reach = .52+drive*1.31;
    const bend = up ? -1 : down ? 1 : (swing === 1 ? -.31 : .28);
    for (let j=0; j<3; j++) {
      stroke(j === 1 ? a : b,alpha*(j === 1 ? 1 : .7),arc,s => {
        const arcY = slash ? (1-cos(s*1.7)) : s*(.68+sin(s*PI));
        const x = tip.x-reach*(slash ? .81*s-.14*sin(PI*s) : s);
        const y = tip.y+arcY*bend*(.49+.84*drive)+(j-1)*.218*sin(PI*s);
        const z = tip.z*(1-s)+sin(PI*s)*(j ? .85 : -.71);
        return at(x,y,z,(j === 1 ? .17 : .066)*sin(PI*s)**.7);
      });
    }
  }

  function defense({t,defend,skill,victim,direction}: Frame, strength: number) {
    const x = victim.pivot.position.x*direction;
    const shield = defend === "block", freeze = skill === "freeze";
    if (shield || skill === "counter") {
      const alpha = shield ? strength : smooth(t,.03,.13)*(1-smooth(t,.16,.28));
      if (alpha < .01) return;
      const px = shield ? x-.58 : hand.x+.26;
      const c = freeze ? 0xbdefff : skill === "guard" ? 0xffc245 : 0x3adaff;
      // A domed, faceted energy lattice with the raised boss at the hit point.
      for (let j=0; j<3; j++) {
        const r = .85-j*.24;
        ring(c,alpha*(j ? .63 : 1),px+.09-j*.078,1.08,0,.32*r,r,.89*r,.067,8,t*1.84);
      }
      for (let i=0; i<8; i++) {
        const angle = i*PI/4+t*1.84, u = cos(angle), v = sin(angle);
        stroke(white,alpha*.53,4,s => at(px-.13+.22*s*s+.272*u*s,1.08+.85*v*s,.756*u*s,.024));
        if (freeze) body(gem,c,alpha,px+.27*u,1.08+.85*v,.76*u,.074,.187,.078,-u,t*4);
      }
    } else if (defend === "dodge") {
      for (let i=0; i<2; i++) {
        const color = i ? colors[victim.id][0] : 0x40faff;
        const angle = t*10+i*PI;
        stroke(color,strength,arc,s => {
          const u = angle-2.49*(1-s);
          return at(x+.71*cos(u),.89+.52*sin(u),.7*sin(u),.11*s);
        });
        body(gem,color,strength,x+.71*cos(angle),.89+.52*sin(angle),.7*sin(angle),.11,.21,.084,angle);
      }
    }
  }

  function impact(frame: Frame, age: number, power: number) {
    const {direction,striker,defend} = frame, blocked = defend === "block";
    const [a,b] = colors[striker.id], c = blocked ? 0x5ceaff : a;
    const {x,y,z} = hit, fade = 1-age, out = 1-fade**3, shock = max(0,1-age*2.15);
    pulse.tint.setHex(c);
    pulse.wave.set(x*direction,min(.38,z),out*3.45,power*fade**2);
    flash.position.set(x*direction,y,z+.59);
    flash.color.setHex(c);
    flash.intensity = shock**2*power*3.9;
    light(hit,c,power*(.72+.78*out),.87*shock,1);
    const r = (.098+out*.92)*power;
    ring(c,shock,x,y,z+.1,r*(blocked ? .39 : 1),r,r*.39,.112*fade);
    // The leading edge spreads across the lane while the back edge rolls
    // into depth. A guard sends the spray back at the attacking fighter.
    stroke(c,.8*fade,circle,s => at(x+cos(s*tau)*r*1.85,.052,
      -.15+sin(s*tau)*r*.62,.063*fade));
    const n = lite ? 10 : 17;
    for (let i=0; i<n; i++) {
      const u = i*2.4, spread = (.76+.31*cos(i*47))*power, length = spread*out;
      const dx = blocked ? -Math.abs(cos(u)) : cos(u)+.35;
      stroke(i%4 ? c : white,1-age*age,4,s => {
        const d = length*(.68+s*.91)+s*.31*shock;
        return at(x+dx*d,y+sin(u)*d-.46*age*age,z+.19+.43*sin(i*7)*d,
          sin(s*PI)*(.057+.084*shock)*power*fade);
      });
    }
    if (!blocked) {
      aftermath(striker.id,hit,age,power);
      if (frame.attack === "ultimate") finisher(striker.id,hit,age);
    }
  }

  function update(frame: Frame) {
    const {t, striker, victim, attack, direction, skill, ranged, heavy, contact, defend} = frame;
    const [a,b] = colors[striker.id], multi = attack === "combo";
    const swing = multi ? Number(t >= .49)+Number(t >= .66) : 0;
    const strike = strikes[swing], twin = attack === "ultimate" || attack === "synergy" || attack === "transform";
    const charged = twin || skill === "risk" || skill === "boost" || skill === "combo" || skill === "counter";
    const power = twin ? 1.36 : charged ? 1.2 : heavy ? 1.09 : .86;
    const open = smooth(t,.035,.22)*(1-smooth(t,multi ? .76 : .52,multi ? .95 : .78));
    const fade = smooth(t,swing ? strike-.086 : .06,swing ? strike-.014 : .26)*
      (1-smooth(t,strike+.01,strike+(multi ? .083 : .162)));
    const age = lastHit < 0 ? 1 : (t-lastHit)/(multi ? .168 : .349);
    if (open === 0 && age >= 1 && !contact) {
      reset();
      return;
    }
    if (swing !== lastSwing) { samples = 0; lastSwing = swing; }
    fx.begin();
    root.scale.x = direction;
    mesh.visible = false;
    pulse.wave.w = flash.intensity = 0;
    // Sample the moving joint, not whichever hand currently happens to be
    // nearest the rival. The chambered hand can be behind the torso.
    const kick = attack === "kick";
    const left = attack === "jab" || attack === "dive" || (multi && swing !== 1);
    const joint = kick ? "FootR" : left ? "HandL" : "HandR";
    striker.root.getObjectByName(joint)!.localToWorld(hand.set(0,kick ? 0 : -.115,kick ? .14 : 0));
    if (twin) {
      striker.root.getObjectByName("HandL")!.localToWorld(other.set(0,-.115,0));
      hand.lerp(other,.5);
    }
    striker.root.getObjectByName("Head")!.localToWorld(fx.faceA.set(0,.25,.113));
    victim.root.getObjectByName("Head")!.localToWorld(fx.faceB.set(0,.25,.113));
    hand.x *= direction;
    tip.copy(hand);
    const flight = smooth(t,attack === "ultimate" ? .26 : .23,strikes[0]);
    if (ranged) {
      // Aim at the guard or chest, then pin the burst to world space as the
      // receiver recoils. A dodged shot continues over the crouching target.
      const miss = defend === "dodge";
      end.set(victim.pivot.position.x*direction-(defend === "block" ? .62 : .245),miss ? 1.83 : 1.13,.23);
      if (lastHit >= 0) end.copy(hit);
      tip.lerp(end,flight);
      tip.y += sin(PI*flight)*(striker.id === 4 ? .48 : .145);
      if (miss) tip.x += 1.67*smooth(t,.4,.55);
    } else {
      // Give the energy on a far-side glove a near-facing lobe. Keep its
      // center on the glove in X/Y even when the arm passes behind the chest.
      tip.z = max(tip.z,.19*fade);
    }
    if (contact) {
      lastHit = t;
      hit.copy(tip);
      hit.z = max(.23,hit.z);
    }
    defense(frame,open);
    if (fade > .03) {
      const size = (ranged ? .93 : .65)*power*(.4+.6*fade);
      light(tip,a,size*1.02,fade*.66,.3);
      flash.position.set(tip.x*direction,tip.y,tip.z+.36);
      flash.color.setHex(a);
      flash.intensity = fade*power*.86;
      trail(t,fade,size*.215,a,b);
      summon(striker.id,tip,t,size,fade,ranged);
      if (!ranged) sweep(attack,swing,t,a,b,fade);
      if (ranged && flight > 0) {
        // A sustained channel to the muzzle after the projectile detaches.
        const count = twin ? 3 : 2;
        for (let j=0; j<count; j++) {
          stroke(j ? b : a,fade*flight,arc,s => {
            const u = s*tau+t*17+j*tau/count;
            const r = sin(PI*s)*(twin ? .288 : .109);
            return at(hand.x+(tip.x-hand.x)*s,hand.y+(tip.y-hand.y)*s+r*cos(u),
              hand.z+(tip.z-hand.z)*s+r*sin(u),power*(striker.id === 5 ? .095 : .063));
          });
        }
      }
    }
    if (open > 0 && (ranged || charged)) {
      // Each cast pulls energy out of the stage, through the actor and
      // into the hand. Twin casts leave a second helix in the accent hue.
      const base = striker.pivot.position.x*direction, c = skill === "risk" ? 0xff2349 : a;
      const count = twin ? 3 : 2;
      const release = smooth(t,.18,.44);
      pulse.tint.setHex(c);
      pulse.wave.set(base*direction,0,.68-.43*release,.56*open);
      for (let j=0; j<count; j++) {
        stroke(j ? b : c,.81*open,circle,s => {
          const turn = s*4.6+t*10+j*tau/count;
          const r = (.8+.22*release)*(1-s*s);
          const h = skill === "boost" ? 1.09 : .27;
          return at(base+(hand.x-base)*s*s+cos(turn)*r,.034+hand.y*s+h*sin(PI*s)*release,
            hand.z*s*s+r*sin(turn),sin(PI*s)*(twin ? .102 : .068));
        });
      }
      if (attack === "transform") {
        // Split the corona as the arms spread on the second pose.
        const lift = smooth(t,.34,.64), r = .83+.27*lift;
        ring(b,open,base,.93+.31*lift,-.66,r,r,.32,.116,8,t*3);
        for (let j=0; j<8; j++) {
          const u = t*3+j*PI/4;
          body(gem,c,open,base+r*cos(u),.93+.31*lift+r*sin(u),-.66+.32*cos(u),
            .078,.186,.083,u-PI/2,t*5);
        }
      }
    }
    if (contact || age < 1) impact(frame,contact ? 0 : age,power);
    fx.end();
  }
  return {update, reset, dispose() {
    reset();
    flash.removeFromParent();
    flash.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    fx.dispose();
  }};
}
