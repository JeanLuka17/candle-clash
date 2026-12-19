import * as THREE from "three";

// Fighter order (there is no "combo" fighter between Nexus and Frostfang).
export const colors = [
  [0xff501c, 0xffd84b], [0xffb014, 0xffef88], [0x36deff, 0x925aff],
  [0xff8931, 0x47faff], [0x97ff24, 0x13ffba], [0xff154d, 0xff7046],
  [0x51edff, 0xb0caff], [0xc4ff25, 0x30ee74], [0xffda16, 0x409dff],
  [0xff6937, 0xc697ff], [0x9545ff, 0xff67ea], [0xff4589, 0xffb577],
];
const gold = 0xffcf46, white = 0xfff5df, ice = 0x92faff;
const { sin, cos, PI, abs, max, min } = Math;
const tau = PI * 2, sides = [-1, 1];
const clamp = (x: number) => max(0, min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
const fract = (x: number) => x - Math.floor(x);
const noise = (i: number) => fract(sin(i * 127.1 + 311.7) * 43758.5453);

// Depth testing protects the far side of a sweep. On the near side project
// back along the camera ray to the fighters, so even a moving camera has a
// clear view of their faces. Only the foreground part of the tube fades.
const fragment = /* glsl */ `
  varying vec3 world;
  varying vec4 ink;
  uniform float spread, fade;
  uniform vec3 faceA, faceB;
  float cover(vec3 head, vec3 ray) {
    vec2 d = world.xy + ray.xy * ((head.z-world.z)/max(.1,ray.z)) - head.xy;
    return smoothstep(-.1,.2,world.z-head.z) * (1.-smoothstep(.18,.39,length(d)));
  }
  float opacity() {
    vec3 ray = cameraPosition - world;
    if (spread < 0.) return ink.a * (1.-.94*max(cover(faceA,ray),cover(faceB,ray)));
    vec2 atHead = world.xy + ray.xy * ((.2-world.z) / max(.1,ray.z));
    vec2 d = vec2(max(0.,abs(atHead.x)-spread), (atHead.y-1.71)*.83);
    float mask = smoothstep(-.18,.16,world.z) * (1.-smoothstep(.34,.59,length(d)));
    return fade * ink.a * (1.-mask);
  }
`;
const common = /* glsl */ `
  attribute vec4 dye;
  varying vec4 ink;
  varying vec3 world;
  void project(vec3 p) {
    ink = dye;
    world = (modelMatrix * vec4(p,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`;

// A single draw for every curved stroke, including forks, comet tails and
// shockwaves. Each instance joins two oriented cross sections of a tube.
// Sharing the frames at the joints avoids seams as the radius/curvature vary.
function strokes(root: THREE.Group, low: boolean, uniforms: THREE.ShaderMaterialParameters["uniforms"]) {
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    vertexShader: common + /* glsl */ `
      attribute vec4 startPoint, endPoint;
      attribute vec3 x0, z0, x1, z1;
      varying vec3 radial, around;
      varying float girth;
      void main() {
        float t = position.y + .5;
        vec4 center = mix(startPoint,endPoint,t);
        girth = center.w;
        vec3 x = mix(x0,x1,t), z = mix(z0,z1,t);
        radial = mat3(modelMatrix) * (x*position.x + z*position.z);
        around = mat3(modelMatrix) * (x*position.z - z*position.x);
        project(center.xyz + center.w * (x*position.x + z*position.z));
      }`,
    fragmentShader: fragment + /* glsl */ `
      varying vec3 radial, around;
      varying float girth;
      void main() {
        vec3 v = cameraPosition-world;
        vec2 ray = vec2(dot(v,radial), dot(v,around));
        float d = abs(ray.y) * inversesqrt(dot(ray,ray)+.00001);
        float light = 1.-smoothstep(.035,.33+.27*smoothstep(.1,.32,girth),d);
        float haze = (1.-d)*(1.-d);
        vec3 col = ink.rgb + light*light*(spread < 0. ? .035 : .12) + .15*(1.-smoothstep(0.,.12,d));
        gl_FragColor = vec4(col,opacity() * (.44*light+.56*haze));
        #include <colorspace_fragment>
      }`,
  });
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, low ? 5 : 8, 1, true);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(cylinder.index);
  geometry.setAttribute("position", cylinder.getAttribute("position"));
  const stride = 24, data = new Float32Array(stride * (low ? 768 : 1280));
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride).setUsage(THREE.DynamicDrawUsage);
  function field(key: string, offset: number, size: number) {
    geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, size, offset));
  }
  field("startPoint", 0, 4); field("x0", 4, 3); field("z0", 7, 3);
  field("endPoint", 10, 4); field("x1", 14, 3); field("z1", 17, 3);
  field("dye", 20, 4);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  root.add(mesh);

  const path = Array.from({ length: 97 }, () => new THREE.Vector4());
  const color = new THREE.Color(), tangent = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3();
  let offset = 0;
  function stroke(tint: number, alpha: number, n: number, sample: (s: number, i: number) => THREE.Vector4) {
    if (alpha < .005 || offset + stride * n > data.length) return;
    color.setHex(tint);
    for (let i = 0; i <= n; i++) path[i].copy(sample(i/n, i));
    for (let i = 0; i <= n; i++) {
      const a = path[max(0, i-1)], b = path[min(n, i+1)];
      tangent.set(b.x-a.x, b.y-a.y, b.z-a.z).normalize();
      if (!i || abs(x.dot(tangent)) > .999) {
        if (abs(tangent.y) < .9) x.set(0,1,0);
        else x.set(1,0,0);
      }
      z.crossVectors(x, tangent).normalize();
      x.crossVectors(tangent, z);
      const k = offset + (i ? 10 : 0);
      path[i].toArray(data, k);
      x.toArray(data, k+4);
      z.toArray(data, k+7);
      if (i) {
        color.toArray(data, offset+20);
        data[offset+23] = alpha;
        offset += stride;
        if (i < n) data.copyWithin(offset, k, k+10);
      }
    }
  }
  return {
    stroke,
    begin() { offset = 0; },
    end() {
      mesh.visible = offset > 0;
      geometry.instanceCount = offset / stride;
      buffer.clearUpdateRanges();
      if (offset) buffer.addUpdateRange(0, offset);
      buffer.needsUpdate = !!offset;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

// One batch each for cut gems, rounded bodies and blocks. The same spherical
// mesh can take a glossy liquid, fractured magma or light-absorbing finish.
export const gem = 0, drop = 1, stone = 2, voidCore = 3, block = 4;
function solids(root: THREE.Group, low: boolean, uniforms: THREE.ShaderMaterialParameters["uniforms"], battle: boolean) {
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: common + /* glsl */ `
      attribute float finish;
      varying float mode;
      varying vec3 local;
      void main() {
        mode = finish;
        local = position;
        vec3 p = position;
        if (mode == 2.) p *= .92 + .14*sin(dot(p,vec3(14.,25.,6.)));
        project((instanceMatrix * vec4(p,1.)).xyz);
      }`,
    fragmentShader: fragment + /* glsl */ `
      varying float mode;
      varying vec3 local;
      void main() {
        vec3 n = normalize(cross(dFdx(world),dFdy(world)));
        vec3 v = normalize(cameraPosition-world);
        vec3 sun = normalize(vec3(-.45,.8,.56));
        float edge = pow(1.-clamp(dot(n,v),0.,1.), 2.);
        float shine = pow(max(0.,dot(n,normalize(v+sun))), 16.);
        vec3 col = ink.rgb * (.66 + .58*dot(n,sun) + edge) + edge*.25 + shine*.8;
        if (mode == 1.) col += ink.rgb*.28 + .35*pow(max(0.,dot(n,v)),8.);
        if (mode == 2.) {
          vec3 p = local*6.;
          float vein = abs(sin(p.y + sin(p.x*1.4 + p.z) + .3*sin(p.z*4.)));
          float heat = 1.-smoothstep(.025,.16,vein);
          col = vec3(.13,.08,.1)*(.5+.5*dot(n,sun)) + ink.rgb*(edge + heat*1.7);
        }
        if (mode == 3.) col = vec3(.005,.001,.014) + ink.rgb*edge*edge;
        gl_FragColor = vec4(col,opacity());
        #include <colorspace_fragment>
      }`,
  });
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  function batch(geometry: THREE.BufferGeometry, count: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const info = new THREE.InstancedInterleavedBuffer(new Float32Array(count*5), 5).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("dye", new THREE.InterleavedBufferAttribute(info, 4, 0));
    geometry.setAttribute("finish", new THREE.InterleavedBufferAttribute(info, 1, 4));
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
    return { mesh, info };
  }
  const gems = batch(new THREE.OctahedronGeometry(1), low ? 112 : 208);
  const spheres = batch(new THREE.IcosahedronGeometry(1, low ? 1 : 2), low ? 48 : 96);
  const blocks = batch(new THREE.BoxGeometry(2,2,2), 80);
  // Keep the sculpted cores readable over their own additive wakes. The
  // thin facets (eyes, fins, etc.) sit on the rounded hulls.
  if (battle) {
    spheres.mesh.renderOrder = 4;
    blocks.mesh.renderOrder = 5;
    gems.mesh.renderOrder = 6;
  }
  const batches = [gems, spheres, blocks];
  function body(form: number, color: number, alpha: number, x: number, y: number, z: number,
    w: number, h = w, d = w, roll = 0, yaw = 0, pitch = 0) {
    if (alpha < .005 || min(w,h,d) < .0001) return;
    const { mesh, info } = form === gem ? gems : form === block ? blocks : spheres;
    if (mesh.count >= info.count) return;
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.rotation.set(pitch,yaw,roll,"ZXY");
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    const k = mesh.count++ * 5;
    tint.setHex(color).toArray(info.array, k);
    info.array[k+3] = alpha;
    info.array[k+4] = form;
  }
  return {
    body,
    begin() { for (const {mesh} of batches) mesh.count = 0; },
    end() {
      for (const {mesh, info} of batches) {
        mesh.visible = !!mesh.count;
        if (!mesh.count) continue;
        info.clearUpdateRanges();
        info.addUpdateRange(0, mesh.count*5);
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count*16);
        info.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const {mesh} of batches) { mesh.dispose(); mesh.geometry.dispose(); }
      material.dispose();
    },
  };
}

// Both presentations share the same bounded geometry pools. In a duel the two
// faces can move independently (including a fall or jump) and leave a clear
// lane for a projectile between them.
export function energy(scene: THREE.Scene, low: boolean, spread = -1) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const faceA = new THREE.Vector3(), faceB = new THREE.Vector3();
  const uniforms = { spread: {value: spread}, fade: {value: 1}, faceA: {value: faceA}, faceB: {value: faceB} };
  const lines = strokes(root, low, uniforms), shapes = solids(root, low, uniforms, spread < 0);
  const scratch = new THREE.Vector4();
  return {
    root, faceA, faceB, stroke: lines.stroke, body: shapes.body,
    at: (x: number, y: number, z: number, radius: number) => scratch.set(x,y,z,radius),
    begin(fade = 1) {
      uniforms.fade.value = fade;
      root.visible = fade > 0;
      lines.begin();
      shapes.begin();
    },
    end() { lines.end(); shapes.end(); },
    dispose() {
      root.removeFromParent();
      lines.dispose();
      shapes.dispose();
      root.clear();
    },
  };
}

export function spectacle(scene: THREE.Scene, ids: number[], variant: number, low: boolean, synergy: boolean):
  { update: (p: number) => void; dispose: () => void } {
  const team = ids.length > 1, victory = !team && variant === 4;
  const fx = energy(scene, low, ids.length === 3 ? 1.5 : team ? .8 : 0);
  const {root, stroke, body, at} = fx;
  root.position.y = 1.25;
  const fighter = ids[0];
  const a = colors[fighter][0], b = team ? colors[ids[1]][0] : colors[fighter][1];
  const hues = team ? ids.map(id => colors[id][0]) : [a,b];
  const circle = low ? 28 : 48, arc = low ? 14 : 24;
  const scale = team ? 1.32 : 1;
  let p = 0, wind = 0, hit = 0, out = 0, flash = 0;

  function ring(color: number, alpha: number, radius: number, width: number, x: number, y: number, z: number,
    tilt = 0, lean = 0, start = 0, sweep = tau) {
    const ct = cos(tilt), st = sin(tilt), cl = cos(lean), sl = sin(lean);
    stroke(color, alpha, sweep === tau ? circle : arc, s => {
      const t = start + s*sweep, h = radius*cos(t), v = radius*sin(t);
      return at(x + h*cl - v*ct*sl, y + h*sl + v*ct*cl, z + v*st,
        sweep === tau ? width : width*sin(PI*s));
    });
  }

  function line(color: number, alpha: number, w: number, x: number, y: number, z: number,
    dx: number, dy: number, dz: number) {
    stroke(color,alpha,1,s => at(x+dx*s, y+dy*s, z+dz*s, w));
  }

  function wave(color: number, delay = 0, floor = false) {
    const t = clamp((p-.35-delay)/.48);
    if (!t || t === 1) return;
    ring(color, 1-t, (.25+ease(t)*1.92)*scale, .12-.09*t, 0, floor ? -1.17 : -.1,
      floor ? .1 : -.6+2.2*t, floor ? PI/2 : .17, -.08);
  }

  function bolt(color: number, alpha: number, seed: number, x: number, y: number, z: number,
    dx: number, dy: number, dz: number, w = .08, jitter = .22) {
    const tick = Math.floor(p*24)*211 + seed*73;
    const n = low ? 10 : 16;
    stroke(color,alpha,n,(s,i) => {
      const r = jitter*sin(PI*s);
      return at(x+s*dx + r*(noise(tick+i)*2-1), y+s*dy + r*(noise(tick+30+i)*2-1),
        z+s*dz + r*(noise(tick+60+i)*2-1), w*(1.2-s*.8));
    });
  }

  // A short pull in, then a ballistic spray. All randomness is indexed so a
  // paused, skipped or replayed frame has exactly the same particle positions.
  function sparks() {
    const n = low ? 28 : 56;
    for (let i = 0; i < n; i++) {
      const k = noise(i), u = noise(i+100), theta = i*2.4 + .6*wind;
      const t = clamp((p-.345-.07*k)/(.34+.31*u)), travel = ease(t);
      const r = (.44+.22*u + (1-wind)*(.6+u*1.4) + travel*(.69+1.61*k))*scale;
      const z = (.5-noise(i+200))*r + travel*.45;
      const w = .009+.019*u;
      const c = i%7 ? hues[i%hues.length] : white;
      body(gem,c,(.45+.55*k)*(1-t*t), r*cos(theta), .85*r*sin(theta)-t*t*.85, z,
        w,w*(1.5+4*flash+2*travel),w,theta-PI/2,p*5);
    }
  }

  function slash(color: number, tilt: number, delay: number, offset = 0, size = 1) {
    const t = clamp((p-.17-delay)/.52), lead = smooth(0,.52,t);
    const tail = smooth(.36,1,t);
    for (let j=0; j<2; j++) {
      stroke(j ? white : color, (1-tail)*lead, arc, s => {
        const u = tail+(lead-tail)*s, angle = 3.7*(u-.5), x = sin(angle)*1.64*size;
        const y = offset + .32*cos(angle) + j*.085;
        return at(x*cos(tilt)-y*sin(tilt), x*sin(tilt)+y*cos(tilt)-.24,
          1.55*cos(angle)-.45 + out, (j ? .036 : .215)*sin(PI*s));
      });
    }
  }

  function wings(color: number, rising: boolean) {
    const count = low ? 5 : 8;
    for (const sign of sides) for (let i=0; i<count; i++) {
      const f = i/count, reach = smooth(.03+f*.14,.4,p);
      const feather = (s: number) => {
        const x = s*(1.98-.89*f)*reach;
        const lift = rising ? out*.48 : -out*1.6;
        return at(sign*(.18+x), -.32 + s*(1.4-1.72*f+lift) - .17*sin(PI*s*1.4),
          -.48 - sin(s*PI)*.53 + s*(f + (rising ? 0 : 1.76*out)), (.12+.08*f)*sin(PI*s));
      };
      stroke(i%3 ? color : gold, .76, arc, feather);
      const tip = feather(.9);
      body(gem,i%3 ? color : gold,.9*reach,tip.x,tip.y,tip.z,.071,.28,.055,
        -sign*(.75+f+(rising ? 0 : out)),p*4);
    }
  }

  function sun(color: number, rim: number, eclipse = false) {
    const r = (.54+.55*wind+.13*flash)*scale;
    body(eclipse ? voidCore : drop, color,.96, eclipse ? 1.6*(1-wind) : 0, .12,-1.65, r,r,.79*r);
    ring(rim,1,r,.23,0,.12,-1.42);
    const n = low ? 12 : 20;
    for (let i=0; i<n; i++) {
      const theta = i*tau/n+p*.8;
      stroke(i%2 ? color : rim,.86,8,s => {
        const angle = theta + s*s*.39;
        const ray = r*(.95+s*(.18+.27*noise(i)+.38*flash));
        return at(ray*cos(angle),.12+ray*sin(angle), -1.38+sin(PI*s)*.52, .135*(1-s));
      });
    }
    if (!eclipse) wave(rim);
  }

  function rain(form: number, color: number) {
    const acid = form === drop, meteor = form === stone;
    const n = (low ? 6 : 11) * (acid ? 3 : 1);
    for (let i=0; i<n; i++) {
      // Stagger the first volley deliberately: the lead meteor hits on .4
      // while two more are still crossing the shot, even at the low count.
      const land = i === 0 ? .4 : .32+.54*fract(i*.38197);
      const t = (p-land)/(meteor ? .36 : .25);
      if (t < -1.35 || t > .62) continue;
      const end = i === 0 ? 1 : (noise(i+18)*2-1)*1.89;
      const x = end*scale+min(0,t)*(meteor ? 1.82 : .4), y = -1.12-min(0,t)*4.15;
      const z = (i === 0 ? .56 : noise(i+47)*2.4-1.46) + min(0,t)*1.1;
      const w = (acid ? .058 : meteor ? .24 : .135)*(.66+noise(i+14));
      const alpha = smooth(.26,0,t);
      body(form,color,alpha,x,y,z,w,w*(meteor ? 1 : acid ? 1.9 : 3.2),w,meteor ? p*6 : .1,i+p*5);
      if (t < .2) for (let j=0; j<(meteor && !low ? 3 : 1); j++) {
        stroke(j ? gold : color, alpha*.9,8,s => at(x-s*(meteor ? .9 : .09)+j*w*.4*sin(s*7+i),
          y+s*(meteor ? 1.98 : 1.14), z-s*.6, w*(1-s)*(j ? .53 : 1.26)));
      }
      if (t > 0 && (!acid || i%3 === 0)) {
        stroke(color,1-t*1.6,16,s => at(x+cos(s*tau)*t, -1.18, z+sin(s*tau)*t, .085*(1-t)));
      }
    }
  }

  function rush(color: number, vertical = false) {
    const n = low ? 10 : 18;
    for (let i=0; i<n; i++) {
      const theta = i*tau/n, r = (.88+.56*noise(i))*scale;
      const t = fract(p*1.6 + noise(i+37));
      stroke(i%4 ? color : b, .44+.55*wind, 8, s => {
        const u = 2*t-1.45+s*.9;
        return vertical ? at(cos(theta)*r*(1-u*.18), u*2, sin(theta)*r-.45, .1*sin(PI*s))
          : at(cos(theta)*r+u*.46, sin(theta)*r*.84+u*.21, u*3.2,.084*sin(PI*s));
      });
    }
  }

  function horns(color: number, pinch = false, fang = false) {
    for (const sign of sides) {
      const blade = (s: number) => {
        const reach = wind-out*.38, hook = sin(s*PI);
        const x = pinch ? 1.56+.2*hook-reach*s*1.46 : .58+.54*hook+s*(.84-.63*reach);
        return at(sign*x, pinch ? -.89+.96*s+.42*hook : (fang ? -1 : 1)*(-.72+s*(.92+reach*.74)),
          -.44+1.55*s+.64*out, (.31+.06*hook)*(1-s*s));
      };
      stroke(color,1,arc,blade);
      for (let j=0; j<5; j++) {
        const v = blade(j*.104);
        body(gem,j%2 ? color : a,.9,v.x,v.y,v.z,.126,.21,.12,sign*.41,p*2+j);
      }
    }
  }

  function quake(color: number, fault = false) {
    const n = fault ? 2 : low ? 7 : 11;
    for (let j=0; j<n; j++) {
      const theta = tau*j/n, reach = .24+wind*.88+out*1.54;
      stroke(color,.7+.3*flash,18,(s,i) => {
        const t = s*reach, split = (noise(i+23*j)-.5)*.26;
        return at(fault ? sides[j]*(.12+out*.54)+split : t*cos(theta)+split,
          -1.185+.08*flash, fault ? -1.82+t*1.76 : t*sin(theta)-split,
          (.06+.12*flash+.04*noise(i))*(1-s*.87));
      });
      if (fault) {
        const sign = sides[j];
        for (let branch=0; branch<3; branch++) {
          stroke(branch ? color : b,wind,13,(s,i) => {
            const v = branch*.25+s*(1-branch*.34);
            return at(sign*(.38+v*.97+noise(i)*.29+branch*s*.64),
              -1.18+v*2.86*wind,-1.5+.45*sin(PI*s),.116*(1-s));
          });
        }
      }
    }
    for (let i=0; i<(low ? 14 : 28); i++) {
      const k = noise(i), theta = i*2.4, r = (.54+k+out*.51)*scale;
      const t = clamp((p-.26-.11*k)/.56), w = .06+.14*k;
      const x = fault ? sides[i%2]*(.32+.36*k+out*.52) : r*cos(theta);
      body(stone,color,1-t*t,x,-1.12+(1.3+k)*sin(t*PI)*(.46+.54*noise(80+i)),
        fault ? k*3.4-1.7 : r*sin(theta),w,w*1.33,w,t*7,i+4*t);
    }
    wave(color,0,true);
  }

  function spires(color: number, form: number, jaw = false) {
    const n = low ? 10 : 16;
    for (let i=0; i<n; i++) {
      const theta = tau*i/n, r = (.98+.38*noise(i))*scale;
      const h = (.36+.46*noise(i+8))*(.16+wind+.18*flash);
      const x = jaw ? 2.84*(i/(n-1)-.5) : r*cos(theta);
      const z = jaw ? .86-.7*x*x : r*sin(theta)-.5;
      const rise = jaw ? .67*wind-.46*out : .46*h;
      body(form,color,.94,x,-1.29+rise,z,jaw ? .114 : .16,h,.18,-.24*x,i+p);
      if (jaw) body(gem,b,.94,x,1.35-rise,z,.114,h,.18,.24*x,i-p);
    }
  }

  function market() {
    const n = 11;
    for (let i=0; i<n; i++) {
      const x = (i-5)*.37, h = .18+noise(i)*.28, t = smooth(i*.024,.4+i*.019,p);
      const y = -.17+.5*x+.18*sin(i*2) - (1-t)*1.5;
      const z = -.88+.24*x*x;
      body(block,i%3 ? a : b, .97,x,y,z,.11,h,.11,0,p*.72);
      line(b,1,.042,x,y-h-.13,z,0,h*2+.26,0);
    }
    stroke(gold,1,10,(s,i) => at((s*4-2)*wind, s*1.97-.73+.2*(i%2),-.3+s*s,.096));
    body(gem,white,wind,1.98*wind,1.25,.7,.15,.34,.12,-.7,p);
  }

  function gale(color: number, accent: number, turns = 1.12, ascending = false) {
    for (let j=0; j<4; j++) {
      stroke(j%2 ? accent : color,.9,circle,s => {
        const theta = s*tau*turns+p*8+j*PI/2;
        const r = (.59+.68*s+.4*hit+.16*sin(tau*s))*scale;
        return at(r*cos(theta), -1.25+s*2.32 + (ascending ? -.71+out*1.55 : 0),
          r*sin(theta)-.26,.155*sin(s*PI));
      });
    }
  }

  function orbit(form: number, color: number, n: number, shoot = false) {
    for (let i=0; i<n; i++) {
      const theta = i*tau/n+p*2.1, k = noise(i);
      const r = (1.24+.36*(1-wind)+out*(shoot ? .92 : .09))*scale;
      const z = -.55+.66*cos(theta*2+.6) + (shoot ? out*(1.8+k) : 0);
      const w = .076+.065*k;
      body(form,i%4 ? color : b,1,r*cos(theta),r*sin(theta)*.92,z,w,w*2.38,w,theta-PI/2,p*6+i);
    }
  }

  function frost() {
    const r = scale*(.53+.92*wind+.25*out);
    ring(ice,.84,r*.8,.057,0,.03,-.97,.18);
    for (let i=0; i<6; i++) {
      const theta = i*PI/3+.28+p*.39, x = r*cos(theta), y = r*sin(theta);
      line(ice,1,.091,0,0,-1.32,x,y,.6);
      for (const sign of sides) for (let j=0; j<2; j++) {
        const t = .5+j*.21, u = theta+sign*.83;
        line(j ? a : ice,1,.071,x*t,y*t,-1.32+.6*t, .27*r*cos(u),.27*r*sin(u),.25);
      }
    }
    wave(ice,0,true);
  }

  function thunder(color: number, cage = false) {
    const n = cage ? 8 : 4;
    for (let i=0; i<n; i++) {
      const angle = i*tau/n+p*1.4;
      const x = cage ? scale*1.3*cos(angle) : sides[i%2]*(.56+.39*i)*scale;
      const z = cage ? 1.3*sin(angle) : .44-i*.33;
      const fall = smooth(.08+i*.023,.39+i*.014,p);
      const alpha = (.55+.45*sin(p*22+i)**2)*smooth(.86,.52,p);
      bolt(color,alpha,i,x*.78,1.94,z,.22*x,-3.1*fall,0,.112,.29);
      if (!low || i%2) bolt(b,alpha,i+12,x*.89,.39,z,x*.31,-.73,.17,.058);
    }
    if (cage) for (const s of sides) ring(color,.94,1.38*scale,.081,0,s*1.11,0,PI/2);
    wave(color,0,true);
  }

  function beam(color: number, electric: boolean) {
    const t = smooth(.24,.405,p), alpha = t*smooth(.86,.51,p);
    const r = .64-.43*wind+.72*out;
    ring(color,1,r,.11,.28,-.16,.56,.23,p*5);
    for (let j=0; j<3; j++) {
      const theta = j*tau/3+p*7;
      const x = 1.84*cos(theta), y = 1.66*sin(theta);
      line(color,wind*(1-out),.055,x,y,-.82,.28-x,-.16-y,1.38);
      if (electric) bolt(j ? b : color,alpha,j,.28,-.16,.56, .8+cos(theta)*.57,
        -.15+sin(theta)*.6,2.66*t,.138,.31);
    }
    line(color,alpha,.31,.28,-.16,.56,1.04*t,-.32*t,2.64*t);
    body(drop,white,1-out,.28,-.16,.56,.21*wind);
  }

  function fountain(color: number, bubbles = false) {
    const n = low ? 12 : 23;
    for (let i=0; i<n; i++) {
      const k = noise(i), theta = i*2.4, h = 1.4+1.35*noise(i+56);
      const t = bubbles ? fract(k+p) : clamp((p-.12-k*.18)/.65);
      const r = (.46+(bubbles ? .92 : 1.57*t))*scale;
      const x = cos(theta)*r, y = -1.11 + (bubbles ? 3*t : h*t*(1-t)*4);
      const z = sin(theta)*r;
      const w = (.046+k*.103)*sin(PI*t);
      body(drop,i%4 ? color : b,.88,x,y,z,w,w*1.21,w);
      if (!bubbles && i%2 && w > .005) stroke(color,.9,9,s => {
        const u = t*(.27+s*.73), radius = (.46+1.57*u)*scale;
        return at(cos(theta)*radius, -1.11+h*u*(1-u)*4, sin(theta)*radius,w*.94*s);
      });
    }
  }

  function dna(color: number, accent: number) {
    for (const sign of sides) {
      stroke(sign > 0 ? color : accent,1,circle,s => {
        const theta = 3*PI*s+5*p, x = sign*cos(theta);
        return at(1.13*scale*x, 3.02*s-1.39,.84*sign*sin(theta)-.33,.14*sin(s*PI));
      });
    }
    for (let i=1; i<13; i++) {
      const s = i/13, theta = 3*PI*s+5*p;
      const x = 1.13*scale*cos(theta), z = .84*sin(theta);
      line(i%2 ? color : accent,.77,.048,-x,s*3.02-1.39,-z-.33,2*x,0,2*z);
    }
  }

  function vortex(color: number, black = false) {
    if (black) body(voidCore,color,1,0,.14,-1.7,1.24*wind);
    const n = low ? 4 : 6;
    for (let j=0; j<n; j++) {
      stroke(j%2 ? color : b, .96, circle, s => {
        const theta = j*tau/n+s*tau*1.18-p*6;
        const r = black ? .94+s*s*1.75 : .23+1.75*s+.1*sin(16*p);
        const x = r*cos(theta), y = r*sin(theta);
        return black ? at(x, .13+.31*y+.29*x, .97*y-1.27,.16*sin(s*PI))
          : at(x,y,-1.76+2.3*s,.14*sin(s*PI));
      });
    }
    if (black) ring(b,1,1.24*wind,.16,0,.14,-1.61);
  }

  function seal(color: number, n: number, angle: number, depth: number, r: number) {
    stroke(color,1,n,s => {
      const theta = angle+s*tau;
      return at(r*cos(theta), r*sin(theta), depth+.3*sin(theta+p*2),.104);
    });
    for (let i=0; i<n; i++) {
      const theta = angle+i*tau/n;
      body(gem,hues[i%hues.length],1,r*cos(theta),r*sin(theta), depth+.3*sin(theta+p*2),
        .112,.22,.112,theta-PI/2,p*6);
    }
  }

  function petals(color: number, n: number, tails = false) {
    for (let i=0; i<n; i++) {
      const f = i/(n-1)-.5, theta = tails ? f*3.48 : i*tau/n+p*.82;
      const reach = (.33+.67*wind)*(tails ? 1.92 : 1.62)*scale;
      stroke(i%2 ? color : b,1,arc,s => {
        const angle = theta+.29*sin(6*s+p*5);
        return at(reach*s*sin(angle), (tails ? -.64 : 0)+reach*s*cos(angle),
          -.89+.68*s*sin(i*2+p*4), (.19+.09*s)*sin(s*PI));
      });
      const u = theta+.29*sin(6+p*5);
      body(gem,white,wind,.97*reach*sin(u),(tails ? -.64 : 0)+.97*reach*cos(u),
        -.89+.68*sin(i*2+p*4),.061,.22,.069,-u,p*5);
    }
  }

  function spirits(n: number, mirror = false) {
    for (let i=0; i<n; i++) {
      const sign = sides[i%2], hue = i%2 ? b : a;
      const path = (s: number) => {
        const t = i*tau/n + p*4 - (1-s)*1.76;
        const x = mirror ? sign*(1.37*cos(t*2)) : scale*1.22*cos(t);
        return at(x, .96*sin(t), .94*sin(t*2)-.35+.66*hit, .184*s*s);
      };
      stroke(hue,1,arc,path);
      const head = path(1);
      body(mirror ? gem : drop,hue,1,head.x,head.y,head.z,.136,mirror ? .34 : .19,.11,i+p*6,p*5);
    }
  }

  function smash(color: number, hammer: boolean) {
    if (hammer) {
      const turn = 2.38*wind-.43*out, x = .42-1.37*sin(turn), y = .42+1.37*cos(turn);
      body(block,gold,1-out,.42-.68*sin(turn),.42+.68*cos(turn),.49,.061,.77,.07,turn);
      body(block,0xff332a,1-out,x,y,.5,.46,.23,.22,turn,-.18);
      for (const s of sides) body(block,gold,1-out,x+s*.4*cos(turn),y+s*.4*sin(turn),.5,.057,.26,.26,turn);
    }
    const r = (.74+.56*flash+.47*out)*scale;
    stroke(color,hit,32,(s,i) => {
      const theta = tau*s+.26, spike = i%2 ? r*(1+.55*noise(i)) : r*.7;
      return at(spike*cos(theta),-.23+spike*sin(theta)*.78,-.47+.54*cos(4*theta),.126);
    });
    wave(white);
  }

  function boulders(clap: boolean, barrage = false) {
    const n = barrage ? 9 : clap ? 2 : 1;
    for (let i=0; i<n; i++) {
      const sign = sides[i%2], t = smooth(.14+.048*i,.42+.048*i,p);
      const x = sign*(clap ? 2.26-1.92*t+out : 1.28-t*.52+.38*sin(i*7));
      const y = barrage ? sin(i*13)*.87 : -.22+.36*(1-t);
      const z = -1+1.92*t+out*(clap ? 0 : 1.5);
      const w = barrage ? .29 : .52;
      body(stone,a,1-out*.83,x,y,z,w,w,w,t*3,i+p*5);
      for (let j=0; j<4; j++) {
        const u = j*PI/2+p*5;
        line(j%2 ? b : a,.82,.066,x+w*cos(u),y+w*sin(u),z,.67*sign,0,-1.9);
      }
    }
    if (clap) bolt(b,hit,4,0,1.56,.98,0,-2.68,0,.18,.32);
    wave(a);
  }

  function volley(single: boolean) {
    const n = single ? 1 : 7;
    for (let i=0; i<n; i++) {
      const f = (i-(n-1)/2)*.26, t = smooth(.09+abs(f)*.16,.43+abs(f)*.18,p);
      const path = (s: number) => {
        const u = s*t;
        return at(single ? .78+sin(4*u)*.64 : f*(.7+u*1.42),
          -.38+sin(u*PI)*1.46+f*.32,-.83+u*2.3+out, (.11+.07*sin(u*PI))*(1-.68*u));
      };
      stroke(a,1-out*.77,arc,path);
      if (single) {
        for (let j=0; j<8; j++) {
          const spine = path(j/9);
          body(gem,a,.94,spine.x,spine.y,spine.z,.106,.188,.104,sin(j*.71),p*4);
        }
        wave(b);
      }
      const tip = path(1);
      body(gem,b,1-out*.72,tip.x,tip.y,tip.z,.14,single ? .46 : .24,.14,-f,p*5,1.05);
    }
  }

  function gaze() {
    const y = -.47, r = .35+.42*wind;
    for (const sign of sides) {
      stroke(b,1,arc,s => at((s*2-1)*r,y+sign*.31*wind*sin(PI*s),.94+.17*sin(PI*s),.089));
    }
    body(drop,a,1,0,y,1,.25*wind);
    body(voidCore,b,1,0,y,1.26,.064,.216*wind,.04);
    for (let i=0; i<4; i++) {
      const t = fract(p*1.6+i*.25);
      ring(a,1-t,.36+t*1.66,.083,0,y,1.04-t*2,.17,p*4);
    }
  }

  function digital() {
    for (let i=0; i<(low ? 28 : 54); i++) {
      const x = sides[i%2]*(.68+noise(i)*.91);
      const y = 1.68-3.1*fract(noise(i+57)+p*(.8+noise(i)));
      const t = noise(i+Math.floor(p*17));
      body(block,i%3 ? a : b,.33+t*.62,x,y,cos(i)*.92,.048+t*.12,.04,.055,0,p*3);
    }
    for (let j=0; j<3; j++) {
      const y = 1.4-fract(p+j*.33)*2.6;
      ring(a,.8,1.16,.063,0,y,0,PI/2);
    }
  }

  function crown(color: number) {
    const y = .89+.041*sin(p*tau)-.44*(1-wind), r = .48;
    ring(color,1,r,.106,0,y,-.57,1.34);
    for (let i=0; i<9; i++) {
      const theta = i*tau/9+p*1.75, x = cos(theta), z = sin(theta);
      const h = .23+.1*cos(theta*3);
      body(gem,color,1,x*r,y+h*.36,-.57+z*r,.17,h*.71,.088,-.21*x,-theta+PI/2);
      body(drop,b,1,x*(r+.045),y+h,-.57+z*r,.048);
    }
  }

  function confetti(pink: boolean) {
    for (let i=0; i<(low ? 28 : 62); i++) {
      const k = noise(i), u = fract(p*(.72+k*.54)+noise(i+84)), t = p*8+i;
      const x = (noise(i+140)*2-1)*2.3 + .34*cos(t);
      body(pink ? drop : gem,i%3 ? a : white,.98,x,1.9-3.3*u,1.38*sin(i*3.9+p),.036,.079,.018,t,i+t,t*.44);
    }
  }

  function celebrate() {
    const angle = .35+p*.84;
    switch (fighter) {
      case 0: // Rebirth
        wings(a,true); ring(gold,1,.65,.09,0,.94,-.48,1.29); break;
      case 1: crown(gold); confetti(false); break;
      case 2: gale(a,b,.89,true); orbit(gem,ice,10); break;
      case 3: rush(gold,true); confetti(false); break;
      case 4: crown(a); fountain(b,true); break;
      case 5: digital(); seal(a,4,PI*.25,-.97,1.44); break;
      case 6: // Folded curtains of aurora behind the ice.
        for (let j=0; j<7; j++) stroke(j%2 ? a : 0x4affaa,.68,circle,s =>
          at((s-.5)*4.6,.65+.44*sin(9*s+p*5+j*.14)+j*.085,-1.53+sin(s*11+p),.129*sin(s*PI)));
        orbit(gem,white,9); break;
      case 7: petals(a,7,true); crown(gold); break;
      case 8:
        ring(a,1,1.18,.12,0,0,-1.1);
        for (let i=0; i<8; i++) {
          const t = angle+i*PI/4;
          bolt(i%2 ? a : b,.94,i,cos(t)*.83,sin(t)*.83,-1.12,.71*cos(t),.71*sin(t),.43);
        }
        crown(gold); break;
      case 9: spires(b,stone); crown(gold); break;
      case 10:
        ring(gold,1,1.14,.48,0,.04,-.86,.18,0,angle,PI*1.48);
        orbit(gem,b,11); crown(a); break;
      case 11: petals(a,5); confetti(true); ring(gold,.97,1.29,.058,0,0,-1.16,.22); break;
    }
  }

  // Each row follows attacks[] in lib/moves, skipping its reserved combo row.
  function attack() {
    switch (fighter) {
      case 0: // Solar Slash · Meteor Rain · Phoenix Dive · Supernova
        if (!variant) { slash(a,.57,0); slash(b,.49,.068,-.21); }
        if (variant === 1) { rain(stone,a); wave(b,0,true); }
        if (variant === 2) { wings(a,false); slash(b,-.23,.074); }
        if (variant === 3) { sun(a,b); wave(white,.09); }
        break;
      case 1: // Golden Rush · Earthquake · Iron Horns · Bull Market
        if (!variant) { rush(a); wave(gold); }
        if (variant === 1) quake(a);
        if (variant === 2) { horns(white); wave(a,0,true); }
        if (variant === 3) market();
        break;
      case 2: // Thunder Breath · Crystal Storm · Dimensional Rift · Absolute Zero
        if (!variant) beam(a,true);
        if (variant === 1) { orbit(gem,ice,17,true); gale(a,b,.64); }
        if (variant === 2) {
          const r = .17+1.03*hit;
          body(voidCore,b,1,0,0,-1.38,r,1.76,.55,-.3);
          for (const sign of sides) stroke(sign > 0 ? a : b,1,32,(s,i) =>
            at(sign*r*sin(PI*s)+.86*(s-.5)+.13*noise(i),3.72*s-1.86,-.87+.52*sin(PI*s),.18));
          orbit(gem,b,10);
        }
        if (variant === 3) { frost(); spires(ice,gem); }
        break;
      case 3: // Sonic Dash · BONK!! · Rocket Mode · Infinite Combo
        if (!variant) { rush(b); slash(a,.22,0); wave(ice,.08); }
        if (variant === 1) smash(gold,true);
        if (variant === 2) { rush(a,true); gale(b,a,.61,true); wave(a,0,true); }
        if (variant === 3) {
          stroke(b,.96,circle*2,s => at(1.44*cos(tau*s),.71*sin(2*tau*s),1.06*sin(tau*s+p*5),.12));
          for (let i=0; i<4; i++) slash(i%2 ? b : a,sides[i%2]*.76,i*.08);
        }
        break;
      case 4: // Toxic Splash · Acid Rain · Mind Trick · Mutation
        if (!variant) { fountain(a); wave(b,0,true); }
        if (variant === 1) rain(drop,a);
        if (variant === 2) { vortex(a); orbit(drop,b,8); }
        if (variant === 3) { dna(a,b); fountain(a,true); }
        break;
      case 5: // Laser Execution · System Override · Black Hole · Omega Protocol
        if (!variant) { beam(a,false); slash(a,-.24,.028); }
        if (variant === 1) digital();
        if (variant === 2) { vortex(a,true); orbit(block,b,13); }
        if (variant === 3) {
          seal(a,3,PI/2+p*1.27,-.71,1.61); seal(b,3,-PI/2-p*1.27,-.36,1.4);
          beam(a,false); wave(a);
        }
        break;
      case 6: // Glacial Bite · Polar Howl · Icefall · Blizzard Pack
        if (!variant) { spires(a,gem,true); wave(ice); }
        if (variant === 1) {
          for (let j=0; j<5; j++) {
            const t = fract(.12+p*1.18+j*.2);
            ring(j%2 ? a : ice,1-t*.82,.42+t*1.4,.096,0,.17,-1.67+t*3.84,.23,t*3);
          }
        }
        if (variant === 2) { rain(gem,ice); spires(a,gem); }
        if (variant === 3) { gale(a,white,1.69); orbit(gem,ice,20); }
        break;
      case 7: // Stinger Strike · Pincer Lock · Venom Volley · Toxic Spiral
        if (!variant) volley(true);
        if (variant === 1) { horns(a,true); wave(b); }
        if (variant === 2) volley(false);
        if (variant === 3) { gale(a,b,1.44); fountain(a,true); }
        break;
      case 8: // Volt Claws · Thunder Drum · Lightning Pounce · Storm Cage
        if (!variant) {
          for (let j=0; j<3; j++) {
            slash(j === 1 ? b : a,-.83,j*.026,.24*(j-1));
            bolt(a,hit,j,-1.21,1.32-j*.23,-.43,2.36,-2.22,1.54);
          }
        }
        if (variant === 1) {
          for (const sign of sides) for (let j=0; j<3; j++) {
            const t = fract(p*2+j/3);
            ring(j%2 ? a : b,1-t,.39+t*.75,.11,sign*.91,.11,-.7+.5*t,sign*.39,p*3);
          }
          bolt(a,hit,0,-1,0,.64,2,0,0,.13,.39); wave(a);
        }
        if (variant === 2) { thunder(a); slash(b,-.93,.053); }
        if (variant === 3) thunder(b,true);
        break;
      case 9: // Granite Fist · Fault Line · Boulder Barrage · Seismic Clap
        if (!variant) boulders(false);
        if (variant === 1) quake(a,true);
        if (variant === 2) boulders(false,true);
        if (variant === 3) boulders(true);
        break;
      case 10: // Shadow Coil · Dusk Fangs · Hypnotic Gaze · Eclipse
        if (!variant) { gale(a,b,1.76); slash(a,.14,.11,-.33); }
        if (variant === 1) { horns(b,false,true); wave(a); }
        if (variant === 2) gaze();
        if (variant === 3) { sun(a,gold,true); ring(b,.9,1.44,.097,0,0,-.33,1.26,-.36); }
        break;
      case 11: // Foxfire · Mirror Dance · Spirit Seals · Nine Tails
        if (!variant) spirits(5);
        if (variant === 1) { spirits(6,true); slash(a,-.46,0); slash(b,.46,.08); }
        if (variant === 2) {
          for (const s of sides) seal(s > 0 ? a : gold,3,s*(PI/2+p*2),-.71,1.45);
          ring(b,1,1.33,.061,0,0,-.76); orbit(block,white,8);
        }
        if (variant === 3) { petals(a,9,true); wave(b,0,true); }
        break;
    }
  }

  function combo() {
    switch (variant) {
      case 0: sun(a,gold); orbit(gem,b,12); break; // Golden Sun
      case 1: gale(a,b); thunder(b); break; // Plasma Storm
      case 2: // Diamond Impact
        seal(a,4,wind*PI,-.83,1.76); orbit(gem,b,14,true); wave(ice); break;
      case 3: rain(stone,b); smash(a,false); break; // Meme Apocalypse
      case 4: wings(a,true); rush(b,true); wave(gold,0,true); break; // Solar Rocket
      case 5: thunder(b); fountain(a); break; // Toxic Lightning
      case 6: // Triple Synergy can use any three fighters.
        for (let i=0; i<3; i++) {
          const angle = PI/2+i*tau/3, color = hues[i];
          const r = 2.04+.34*(1-wind)+.18*flash, h = 1.22+.09*flash;
          const x = r*cos(angle), y = h*sin(angle)-.16;
          line(color,1,.143,x,y,-.9,r*cos(angle+tau/3)-x,h*sin(angle+tau/3)-.16-y,.01);
          stroke(color,1,arc,s => {
            const u = angle+2.54*(1-s)+p*1.5;
            return at(x*s+(1-s)*cos(u),y*s+(1-s)*sin(u),-.86+1.76*sin(PI*s),.2*sin(PI*s));
          });
          body(drop,color,1,x,y,-.88,.21);
        }
        wave(white); break;
      case 7: frost(); rain(gem,b); spires(a,gem); break; // Permafrost
      case 8: rush(a); thunder(b); break; // Thunder Rush
      case 9: petals(a,12); fountain(b,true); break; // Plague Bloom
      case 10: quake(gold); spires(b,block); break; // Golden Quake
      case 11: // Twilight Spirits
        spirits(2);
        for (let j=0; j<2; j++) ring(hues[j],1,1.52,.32,0,0,-.61,.4,0,p*4+PI*j,2.87);
        break;
    }
  }

  function paired() {
    // Keep each hand's own hue as the two streams cross and exchange sides.
    for (let i=0; i<2; i++) {
      const sign = sides[i];
      stroke(hues[i],1,circle,s => {
        const t = s*(.35+wind*.65), turn = t*tau+p*3;
        return at(sign*(1.86-3.72*t), -.37+.48*sign*sin(turn), .85*sign*cos(turn)+.16,.156*sin(PI*s));
      });
    }
    // Pair identity is independent of slot order and of the combo indices.
    const lo = min(fighter,ids[1]), hi = max(fighter,ids[1]);
    const left = colors[lo][0], right = colors[hi][0];
    switch (lo*10+hi) {
      case 1: // Golden Sun: two halves lock into a solar corona.
        for (let i=0; i<2; i++) ring(hues[i],1,1.48,.28,sides[i]*(1-wind),0,-.83,.22,0,
          PI*i+p*4,PI);
        orbit(gem,gold,18,true); break;
      case 2: thunder(right,true); wings(left,false); break; // Plasma Storm
      case 3: rush(gold,true); gale(left,right,.79,true); break; // Solar Rocket
      case 4: dna(left,right); fountain(white,true); break; // Antidote
      case 12: // Diamond Impact: two interpenetrating prisms.
        for (let i=0; i<2; i++) seal(hues[i],4,sides[i]*(1-wind),i*.64-.95,1.49+.42*i);
        wave(gold); break;
      case 13: rush(gold); orbit(gem,left,17,true); wave(white,.045); break; // Gold Rush
      case 14: // Vault: a tumbler snaps into the protective green shell.
        ring(right,1,1.65,.165,0,0,-.66);
        seal(left,8,1.57*wind,-.56,1.51); orbit(block,gold,12); break;
      case 23: // Aftershock
        quake(right); wave(left,.075); wave(left,.18,true); break;
      case 24: // Toxic Lightning
        for (const sign of sides) bolt(right,hit,sign,-1.9,sign*1.36,-.61,3.8,-2.45*sign,1.4,.157,.52);
        rain(drop,right); wave(left); break;
      case 34: // Meme Apocalypse
        smash(left,false); fountain(right); orbit(block,left,9,true); break;
    }
  }

  let disposed = false;
  function update(progress: number) {
    if (disposed) return;
    p = clamp(progress);
    wind = smooth(.02,.4,p);
    hit = smooth(.23,.4,p)*smooth(.92,.54,p);
    out = ease((p-.4)/.59);
    flash = smooth(.325,.4,p)*smooth(.59,.4,p);
    fx.begin(smooth(0,.08,p)*smooth(1,.8,p));
    if (!root.visible) return;
    if (team) {
      if (synergy) paired();
      else combo();
    } else if (victory) celebrate();
    else attack();
    sparks();
    fx.end();
  }

  return { update, dispose() {
    if (disposed) return;
    disposed = true;
    fx.dispose();
  }};
}
