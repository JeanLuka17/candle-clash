import * as THREE from "three";

// Key light, accent, zenith and horizon, in StageScenery order.
const palettes = [
  [0x34ecff, 0xff3eb5, 0x100e36, 0x812d74],
  [0xffb233, 0xff401e, 0x200d25, 0xb13621],
  [0x88ffff, 0x948aff, 0x101548, 0x3777ac],
  [0xa0ff73, 0xff59e4, 0x041429, 0x10705a],
  [0x8874ff, 0xff63e5, 0x050418, 0x251347],
  [0x49faff, 0xffae52, 0x030a19, 0x123857],
];
const signals = new Map([
  ["bull", 0x36ff9b], ["bear", 0xff315c], ["storm", 0xbb88ff],
  ["freeze", 0x84eeff], ["reversal", 0xffbf45],
]);
const sides = [-1, 1];
const tau = 2 * Math.PI;

// One impact per arena, shared by the floor, front bevel and drifting dust.
// Separate scenes (portraits/cut-ins) never inherit a battle's impact.
const pulses = new WeakMap<THREE.Scene, { wave: THREE.Vector4; tint: THREE.Color }>();
export function stagePulse(scene: THREE.Scene) {
  let pulse = pulses.get(scene);
  if (!pulse) {
    pulse = { wave: new THREE.Vector4(0,0,0,0), tint: new THREE.Color() };
    pulses.set(scene, pulse);
  }
  return pulse;
}

const uniformsGLSL = /* glsl */ `
  uniform vec3 key, accent, signalColor, hitColor;
  uniform vec4 wave; // floor origin x,z, expanding radius and strength
  uniform float clockTime, energy;
  // Keep the wings visible at 6:1, even when looking diagonally down the stage.
  float visibilityAt(vec3 world) {
    float lane = abs(world.x)/(6.-world.z);
    return (1.-.81*smoothstep(.92,2.1,lane))*(1.-smoothstep(2.1,4.25,lane));
  }
  vec3 shade(vec3 rgb, vec3 world) {
    return mix(vec3(.0014,.002,.008),rgb,visibilityAt(world));
  }
`;
const writeColor = /* glsl */ `
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
`;

// The sky is a distant world-space plane. Its landmarks have less parallax than
// the buildings, mountains and silhouettes in front of it.
const sky = /* glsl */ `
  uniform vec3 zenith, horizon;
  varying vec2 p;
  float hash(vec2 v) {
    vec3 q = fract(v.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 v) {
    vec2 i = floor(v), f = fract(v);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float glow(float d, float k) { return exp(-abs(d)*k); }
  void main() {
    float t = clockTime;
    vec2 q = p - vec2(0., 1.05);
    float r = length(q);
    #if LOW_DETAIL
      float mist = .5 + .18*sin(p.x*.72 + p.y*1.4 + .046*t);
    #else
      float mist = noise(p*vec2(.38,1.5) + vec2(.046*t,0.));
    #endif
    vec3 col = mix(horizon, zenith, smoothstep(-1.8, 5., p.y+.72*mist));
    col *= .68 + .38*mist;
    #if STAGE == 0
      // Stripes get progressively wider below the equator of the setting sun.
      col += accent * .29 * glow(r-2.38, .74);
      float gap = 1.-smoothstep(-2.6,.55,q.y);
      float band = smoothstep(gap*.51, gap*.51+.11, fract(q.y*2.65));
      vec3 sun = mix(vec3(.28,.006,.28), vec3(.95,.40,.095), smoothstep(-1.5,2.6,q.y));
      col = mix(col, mix(col*.36,sun,mix(1.,band,smoothstep(0.,.12,gap))), 1.-smoothstep(2.34,2.39,r));
    #elif STAGE == 1
      col += accent * (mist*.12 + glow(r,.45)*.67);
      col += key * glow(length(q*vec2(.83,1.4)),.58) * (.69+.1*sin(2.*t));
    #elif STAGE == 2
      float arc = q.y-1.2-.72*sin(p.x*.51+t*.15)-.25*sin(p.x*1.3);
      float veil = smoothstep(-.1,.18,arc)*exp(-max(arc,0.)*1.6);
      col += vec3(.02,.42,.23)*veil*(.3+.6*noise(vec2(p.x*7.-p.y,t*.28)));
      col += key * (.28*glow(r-2.45,.85) + .18*(1.-smoothstep(2.43,2.48,r)));
      col += key * .26*glow(r-2.68,28.);
    #elif STAGE == 3
      float shaft = p.x-.46*p.y+.14*sin(t*.37);
      col += vec3(.17,.33,.09)*noise(vec2(shaft*2.,.1))*glow(shaft,.19)*smoothstep(-2.,4.,p.y);
    #elif STAGE == 4
      vec2 d = mat2(.978,-.208,.208,.978)*(p-vec2(0.,.6));
      float radius = length(d);
      vec3 plasma = mix(key,accent,smoothstep(-4.,4.,d.x));
      col += plasma*(.21*mist*mist*glow(d.y,.62)+.46*glow(radius-2.04,2.8));
      float disc = length(d*vec2(.14,1.));
      float trails = glow(disc-.77,12.) + .37*glow(disc-.94,32.) + .19*glow(disc-1.22,46.);
      col = mix(vec3(.002,.001,.01),col,smoothstep(1.83,1.96,radius));
      col += (plasma+.24)*(.68*glow(radius-1.95,22.)+.17*glow(radius-2.25,34.));
      col += (plasma+.12)*trails*(.64+.28*sin(d.x*3.+t)) * step(0.,max(radius-1.92,-d.y));
    #else
      vec2 cell = vec2(1.,1.732);
      vec2 a = mod(p,cell)-.5*cell, b = mod(p-.5*cell,cell)-.5*cell;
      vec2 h = abs(dot(a,a)<dot(b,b)?a:b);
      col += key * .064 * glow(max(h.x,dot(h,vec2(.5,.866)))-.5,37.);
    #endif
    #if STAGE == 0 || STAGE == 2 || STAGE == 4
      vec2 uv = p*2.25;
      float star = hash(floor(uv));
      vec2 off = fract(uv)-.22-.57*vec2(fract(star*38.),fract(star*91.));
      float stars = smoothstep(.68,.98,star)*glow(length(off),25.)*smoothstep(2.6,4.,r);
      col += vec3(.44,.68,1.)*stars;
    #endif
    col += signalColor*energy*.045*glow(p.y-1.,.45);
    col *= (.36+.36*smoothstep(-1.6,3.,p.y))*smoothstep(-7.,-2.2,p.y);
    col = shade(col,vec3(p,-15.));
    ${writeColor}
  }
`;

// One opaque surface, with antialiased inlays, reflected light and a travelling
// market pulse. No transparent overlays between the feet and their shadows.
const floor = /* glsl */ `
  varying vec2 p;
  float stripe(float d, float width) {
    float aa = max(.001, fwidth(d)*.65);
    return 1.-smoothstep(width-aa,width+aa,abs(d));
  }
  void main() {
    float x = p.x, z = p.y;
    float rim = min(.73-z, z+2.34);
    vec2 tile = p;
    #if STAGE == 2 || STAGE == 4
      tile = mat2(.707,-.707,.707,.707)*p;
    #elif STAGE == 1 || STAGE == 3
      tile.x += .52*abs(z+.36);
    #endif
    vec2 seam = abs(fract((tile+vec2(.6,.31))/vec2(1.2,.93))-.5);
    vec3 neon = mix(key,accent,smoothstep(-2.6,2.6,x));
    neon = mix(neon,signalColor,energy*.82);
    float reflection = .5+.26*sin(x*5.+sin(z*17.+clockTime)*.06)+.16*cos(x*11.);
    float halo = exp(-max(rim,0.)*6.);
    vec3 col = vec3(.008,.013,.032) + neon*(.035*reflection+.087*halo);
    col += neon * .09*stripe(min(seam.x,seam.y),.008);
    vec2 center = vec2(x*.53,z+.23);
    float r = length(center);
    float mark = r;
    #if STAGE == 2
      mark = dot(abs(center),vec2(.79,1.));
    #elif STAGE == 1 || STAGE == 5
      mark = max(abs(center.y), dot(abs(center),vec2(.866,.5)));
    #elif STAGE == 3
      mark = length(vec2(center.x*.8,abs(center.y)+.14));
    #endif
    col += neon*(.23*stripe(mark-.79,.015)+.06*stripe(mark-.87,.012));
    col += neon*(.81*stripe(rim-.04,.026) + .32*stripe(rim-.17,.012));
    col += (neon+.12)*stripe(rim-.275,.031)*step(.25,fract(x*2.5))*.27;
    col += signalColor * energy*.13*exp(-abs(fract(r*.35-clockTime*.62)-.5)*16.);
    if (wave.w > 0.) {
      float dist = length(p-wave.xy), band = abs(dist-wave.z);
      float trail = exp(-dist*1.9) + exp(-band*4.)*(.26 + .37*reflection);
      col += wave.w * hitColor * (.51*stripe(band,.043) + .42*trail + halo*trail);
    }
    col = shade(col,vec3(x,0.,z));
    ${writeColor}
  }
`;

// Facet shading is independent of the number and strength of fighter lights.
const solidVertex = /* glsl */ `
  varying vec3 tint, world;
  void main() {
    mat3 m = mat3(instanceMatrix);
    vec3 n = normalize(mat3(modelMatrix)*m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
    float light = .27+.75*max(0.,dot(n,vec3(-.45,.56,.70)));
    tint = instanceColor*light;
    world = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
    gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;
const solidFragment = /* glsl */ `
  varying vec3 tint, world;
  void main() {
    // Reserve the strongest light for the foreground and the center landmark.
    float lane = abs(world.x)/(6.-world.z);
    float exposure = mix(.84,.48,smoothstep(.06,.22,lane));
    vec3 col = tint * mix(exposure,1.,smoothstep(-2.4,0.,world.z));
    if (wave.w > 0. && world.z > .69) {
      float crest = abs(abs(world.x-wave.x)-wave.z);
      col += hitColor * wave.w * .55 * exp(-crest*3.);
    }
    #ifdef FLOW
      vec2 f = world.xy*vec2(18.,4.);
      float streak = sin(f.y + clockTime*5. + sin(f.x)*3.);
      col *= .9+.29*streak;
      col += key * .12*pow(max(0.,streak),9.);
    #endif
    col = shade(col,world);
    ${writeColor}
  }
`;

// Particles and soft lights share a quad. Only the uniforms change per frame,
// including when the market reverses direction or stops mid-flight.
const spriteVertex = /* glsl */ `
  uniform float travel, wind;
  varying vec2 coord;
  varying vec3 tint;
  varying float strength;
  void main() {
    coord = position.xy*2.;
    vec4 center = instanceMatrix[3];
    vec2 offset = position.xy * vec2(instanceMatrix[0].x,instanceMatrix[1].y);
    float seed = center.x*11. + center.z;
    tint = mix(instanceColor, signalColor, energy*.6);
    #ifdef DUST
      float speed = .82+.32*sin(seed);
      center.y = mod(center.y+travel*speed,5.)-.7;
      center.x += .17*sin(clockTime*1.3+seed) + wind*speed;
      center.x = mod(center.x+16.,32.)-16.;
      #if STAGE == 0
        offset.x += offset.y*.22;
      #endif
      strength = (.55+.26*sin(seed+clockTime*2.)) * smoothstep(-.7,.1,center.y);
      strength *= .83+.48*energy;
      if (wave.w > 0.) {
        vec2 radial = center.xy - vec2(wave.x,1.);
        float front = wave.w * max(0., 1.-abs(length(radial)-wave.z));
        center.xy += radial * front * .22;
        tint = mix(tint,hitColor,min(1.,front));
        strength += front*.5;
      }
    #else
      strength = .51+.07*sin(seed+clockTime*1.7);
    #endif
    strength *= visibilityAt((modelMatrix*center).xyz);
    vec4 viewPos = modelViewMatrix*center;
    viewPos.xy += offset;
    gl_Position = projectionMatrix*viewPos;
  }
`;
const spriteFragment = /* glsl */ `
  varying vec2 coord;
  varying vec3 tint;
  varying float strength;
  void main() {
    float falloff = max(0.,1.-length(coord));
    #ifndef DUST
      falloff *= falloff;
    #endif
    gl_FragColor = vec4(tint, strength*falloff);
    #include <colorspace_fragment>
  }
`;

const primitives = {
  block: () => new THREE.BoxGeometry(),
  pane: () => new THREE.PlaneGeometry(),
  flow: () => new THREE.PlaneGeometry(),
  pillar: (low: boolean) => new THREE.CylinderGeometry(.5, .5, 1, low ? 6 : 8),
  peak: () => new THREE.ConeGeometry(.5, 1, 6),
  caldera: () => new THREE.CylinderGeometry(.069, .5, 1, 16),
  shard: () => new THREE.OctahedronGeometry(.5),
  rock: (low: boolean) => low ? new THREE.IcosahedronGeometry(.5) : new THREE.DodecahedronGeometry(.5),
  cap: (low: boolean) => new THREE.SphereGeometry(.5, low ? 8 : 12, low ? 3 : 5, 0, tau, 0, Math.PI / 2),
  link: (low: boolean) => new THREE.TorusGeometry(.4, .085, low ? 4 : 5, low ? 8 : 12),
  orbit: (low: boolean) => new THREE.TorusGeometry(.49, .008, low ? 4 : 5, low ? 36 : 64),
  glow: () => new THREE.PlaneGeometry(),
  dust: () => new THREE.PlaneGeometry(),
};
type Shape = keyof typeof primitives;

function builder(root: THREE.Group, arena: number, low: boolean, pulse: ReturnType<typeof stagePulse>) {
  const [light, accent, zenith, horizon] = palettes[arena];
  const uniforms = {
    key: { value: new THREE.Color(light) }, accent: { value: new THREE.Color(accent) },
    zenith: { value: new THREE.Color(zenith) }, horizon: { value: new THREE.Color(horizon) },
    signalColor: { value: new THREE.Color(light) }, energy: { value: 0 },
    wave: { value: pulse.wave }, hitColor: { value: pulse.tint },
    clockTime: { value: 0 }, travel: { value: 0 }, wind: { value: 0 },
  };
  function shader(vertexShader: string, fragmentShader: string, kind?: Shape) {
    const sprite = kind === "glow" || kind === "dust";
    return new THREE.ShaderMaterial({
      uniforms, defines: { STAGE: arena, LOW_DETAIL: Number(low), DUST: kind === "dust", FLOW: kind === "flow" },
      vertexShader: uniformsGLSL + vertexShader,
      fragmentShader: uniformsGLSL + fragmentShader,
      toneMapped: false, transparent: sprite, depthWrite: !sprite,
      blending: sprite ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  }
  function plane(width: number, height: number, z: number, ground: boolean) {
    const geometry = new THREE.PlaneGeometry(width, height);
    if (ground) geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, z);
    const material = shader(`
      varying vec2 p;
      void main(){
        p = position.${ground ? "xz" : "xy"};
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        ${ground ? "" : "gl_Position.z = gl_Position.w*.999999;"}
      }`, ground ? floor : sky);
    const surface = new THREE.Mesh(geometry, material);
    if (!ground) {
      surface.frustumCulled = false;
      // Run the procedural sky last among opaque surfaces. The far-plane
      // depth test skips noise and star shading behind actors and scenery.
      surface.renderOrder = 10;
      material.depthWrite = false;
    }
    root.add(surface);
  }
  plane(320, 90, -15, false);
  plane(64, 3.07, -.805, true);

  // A private seed keeps the composition stable on remount and leaves gameplay RNG alone.
  let seed = 7919 + arena;
  function random() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  }
  const batches = new Map<Shape, { matrix: THREE.Matrix4; color: number }[]>();
  const transform = new THREE.Object3D();
  function put(kind: Shape, color: number, x: number, y: number, z: number,
    w: number, h: number, d: number, roll = 0, yaw = 0, pitch = 0) {
    transform.position.set(x, y, z);
    transform.rotation.set(pitch, yaw, roll, "ZYX");
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    if (!batches.has(kind)) batches.set(kind, []);
    batches.get(kind)!.push({ matrix: transform.matrix.clone(), color });
  }
  function bar(color: number, x: number, y: number, x2: number, y2: number, z: number, width: number, z2 = z) {
    const length = Math.hypot(x2-x, y2-y);
    put("block", color, (x+x2)/2, (y+y2)/2, (z+z2)/2, width, Math.hypot(length,z2-z)+width*.36, width,
      Math.atan2(x-x2,y2-y), 0, Math.atan2(z2-z,length));
  }
  function glow(color: number, x: number, y: number, z: number, width: number, height = width) {
    put("glow", color, x, y, z, width, height, 1);
  }
  const solid = shader(solidVertex, solidFragment);
  const geometries = new Map<Shape, THREE.BufferGeometry>();
  // Flush a whole layer together so moving assemblies can share one pivot.
  function flush() {
    const layer = new THREE.Group();
    for (const [kind, items] of batches) {
      let geometry = geometries.get(kind);
      if (!geometry) {
        geometry = primitives[kind](low);
        if (geometry.index) geometry = geometry.toNonIndexed();
        geometry.computeVertexNormals();
        geometries.set(kind, geometry);
      }
      const material = kind === "glow" || kind === "dust" ? shader(spriteVertex, spriteFragment, kind)
        : kind === "flow" ? shader(solidVertex, solidFragment, kind) : solid;
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      const tint = new THREE.Color();
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setHex(color));
      });
      if (kind === "dust") mesh.frustumCulled = false;
      layer.add(mesh);
    }
    batches.clear();
    root.add(layer);
    return layer;
  }
  return { light, accent, uniforms, low, random, put, bar, glow, flush };
}
type SetBuilder = ReturnType<typeof builder>;

function neonDistrict({ put, glow, bar, random, low, light, accent, flush }: SetBuilder) {
  // Orbiting trading beacons hang above the two transit terminals.
  for (const s of sides) {
    const x = s*5.7, color = s < 0 ? light : accent;
    put("shard", s < 0 ? 0x48bbeb : 0xe75abb, x, 1.73, -3.9, .92, 1.54, .92, 0, .47);
    put("orbit", color, x, 1.73, -3.9, 1.75, 1.75, 1.75, .37*s, 0, 1.26);
    glow(color, x, 1.73, -3.36, 2.8);
  }
  const beacons = flush();
  for (const s of sides) {
    for (let layer = 0; layer < 3; layer++) {
      const z = [-11.5, -7, -4][layer], body = [0x38204e, 0x181937, 0x090f27][layer];
      const step = [1.08,1.31,1.56][layer];
      for (let i = 0; i < [28,18,12][layer]; i++) {
        const x = s*(i+.51)*step, w = step*(.74+.3*random());
        const front = z+.5+random()*.45, tone = random() < .5 ? 0x318ccb : 0xda388f;
        const height = Math.min(1,i/4)*(1.3+random()*2.15) - layer*.55 - .26;
        put("block", body, x, height-2.5, front-.5, w, 5, 1);
        if (low && (i > 9 || layer === 0)) continue;
        put("block", body, x, height+.1, front-.52, w*.66, .23, .64);
        put("block", 0x06091e, x+s*w*.32, height-2.12, front+.03, .18*w, 4.2, .12);
        put("block", tone, x-s*w*.46, height-.69, front+.018, .023, 1.41, .04);
        put("block", tone, x-s*w*.18, height, front+.018, .58*w, .031, .04);
        const aerial = .27+random()*.51;
        put("block", body, x, height+aerial/2, front-.44, .039, aerial, .045);
        put("block", 0xff5474, x, height+aerial, front-.44, .065, .058, .065);
        if (i < 2 || i > 17) continue;
        for (let y = height-.18; y > -1.55; y -= low ? .37 : .22) {
          for (const k of [-.28, -.09, .1]) {
            if (random() > .48) put("pane", random() < .88 ? 0x5083ab : tone, x+s*w*k, y, front+.02, .115*w, .052, 1);
          }
        }
        if (layer === 2 && i%2 === 0) {
          // A small candlestick ticker inset in the nearest façades.
          put("block", 0x111128, x, height-.63, front+.14, 1, .8, .08);
          for (let j = 0; j < 7; j++) {
            const u = x+(j-3)*.126, v = height-.7+.15*Math.sin(j*1.31);
            const candle = random() < .4 ? 0xff4984 : 0x37ddb4;
            put("block", candle, u, v, front+.2, .074, .17, .02);
            put("block", candle, u, v, front+.2, .016, .38, .02);
          }
          glow(tone, x, height-.63, front+.25, 2.1, 1.3);
        }
      }
    }
    for (let i = 0; i < 14; i++) {
      const x = s*(3.8+i*.51);
      const y = (j: number) => 2.17+.018*(j-6)**2;
      for (const dy of [0,.11]) bar(0x060a1b, x, y(i)+dy, x+s*.51, y(i+1)+dy, -3.25, .025);
    }
    put("block", 0x0c0d25, 5.7*s, -.6, -3.92, 1.54, 2.34, 1.13);
    put("block", s < 0 ? light : accent, 5.7*s, .57, -3.91, 1.54, .045, 1.16);
    bar(0x131330, 0, -.74, 17*s, .57, -4.8, .24);
    bar(s < 0 ? 0x2896ad : 0xbb358f, 0, -.63, 17*s, .68, -4.66, .043);
  }
  return (time: number) => { beacons.position.y = .11*Math.sin(time*1.5); };
}

function mountains({ put, random }: SetBuilder, ice: boolean) {
  for (const s of sides) {
    for (let i = 0; i < 16; i++) {
      const x = (1.7+i*2.46)*s, y = Math.min(1,i*.4)*(2+random()*2.6);
      put("peak", ice ? 0x344f90 : 0x652338, x, y-4, -12.6, 8, 8, 4.6, 0, .3);
      if (ice) put("peak", 0x7daee7, x, y-.82, -12.5, 1.86, 1.75, 1.3, 0, .3);
    }
  }
}

function solarForge(set: SetBuilder) {
  const { put, glow, bar, random, low, light, accent, flush } = set;
  for (let i = 0; i < 14; i++) {
    const x = (random()-.5)*1.46, h = .72+1.55*random();
    put("peak", i%3 ? accent : light, x*1.47, -.16+h*.33, 0, .53, h, .53, -x*.94);
  }
  for (let i = 0; i < (low ? 18 : 48); i++) {
    put("shard", i%3 ? light : accent, (random()-.5)*3.6, random()*1.68, random()*.54,
      .032, .04+random()*.13, .04, random()-.5);
  }
  const jets = flush();
  jets.position.set(0, 1.51, -9);
  mountains(set, false);
  put("caldera", 0x4e1421, 0, -.82, -9, 13.6, 4.65, 6.2);
  put("pillar", light, 0, 1.51, -9, 1.92, .11, 1.05);
  glow(0xff581e, 0, 1.85, -8.24, 6.5, 4.3);
  glow(0xffb834, 0, 1.57, -8.15, 3.6, 1.8);
  for (const s of sides) {
    for (const angle of [.24,.68,1.22]) {
      let x = s*Math.sin(angle)*.94, y = 1.51, z = -8.97+.43*Math.cos(angle);
      for (let i = 1; i <= 10; i++) {
        const a = angle+.23*(random()-.5), radius = .94+i*.32;
        const nx = s*radius*Math.sin(a), ny = 1.51-i*.254, nz = -8.95+radius*.456*Math.cos(a);
        bar(i%3 ? 0xff5922 : 0xff9628, x, y, nx, ny, z, .045+.09*random(), nz);
        if (i%4 === 0) bar(accent, x, y, nx+s*.29, ny-.18, z, .036, nz+.12);
        x = nx;
        y = ny;
        z = nz;
      }
    }
    for (let i = 0; i < 12; i++) {
      const x = (4.5+i*1.68)*s, y = .34+random()*1.64;
      put("rock", 0x381427, x, y-2.15, -6, 3.5, 4.65, 2.4, s*.19, .35);
      if (i%2 === 0) {
        put("flow", 0xcb361c, x, y-1.35, -4.67, .77, 2.7, 1);
        for (let j = 0; j < 8; j++) {
          const h = 1.25+random()*1.44;
          put("flow", j%2 ? light : accent, x+(j-3.5)*.096, y-h/2, -4.62, .041+random()*.052, h, 1);
        }
        bar(0xff7623, x-.59, y, x+.39, y, -4.61, .064);
        glow(accent, x, y-1.36, -4.46, 2.9, 4.4);
      }
    }
    for (const x of [3.44, 7.9, 12.8]) {
      const count = low ? 9 : 12;
      for (let j = 0; j < count; j++) {
        put("link", 0x251528, s*(x+j*.045), 3.68-j*.27, -3.24, .25, .45, .28, s*.17, j%2 ? 1.25 : 0);
      }
    }
  }
  put("block", 0xe44318, 0, -.66, -5.8, 44, .31, 3);
  glow(accent, 0, -.46, -4.23, 17, 1.4);
  for (let i = -26; i <= 26; i++) {
    put("rock", 0x1b1020, i*.73, -.79, -3.1, 1.7, .7+random()*1.4, 1.19, random());
  }
  return (time: number) => { jets.scale.y = 1+.11*Math.sin(time*3.9)+.057*Math.sin(time*6.3); };
}

function crystalPalace(set: SetBuilder) {
  const { put, bar, glow, random, light } = set;
  mountains(set, true);
  put("block", 0x263773, 0, -1, -8.3, 7.8, 2.4, 1.4);
  for (let i = -5; i <= 5; i++) {
    const x = i*.79, z = -9+.35*(Math.abs(i)%2);
    const h = [3.48,2.16,2.77,1.9,1.35,1.76][Math.abs(i)], w = i === 0 ? 1.22 : .74;
    put("pillar", 0x5376b2, x, h-3.1, z, w, 3.58, w, 0, .24);
    put("peak", 0x739aff, x, h-.66, z, 1.19*w, 1.44, 1.19*w, 0, .24);
    put("pillar", light, x, h-1.35, z, 1.17*w, .064, 1.17*w);
    put("shard", 0xd8ffff, x, h+.05, z, .083, .44, .083);
    for (const k of [-.17,.17]) {
      put("block", 0x182c71, x+k*w, h-2.1, z+.46*w, .17*w, 1.13, .088);
      put("block", light, x+k*w, h-1.9, z+.52*w, .047, .6, .037);
    }
  }
  put("peak", 0x47569d, 0, .44, -7.56, 3.8, 1.13, 1.68);
  put("link", 0x7cbfff, 0, -.58, -6.63, 1.48, 1.82, .65);
  put("pillar", 0x4892c8, 0, -.58, -6.68, 1.33, .21, 1.46, 0, 0, Math.PI/2);
  glow(0x74ebff, 0, -.24, -6.46, 4.2, 3.28);
  for (const s of sides) {
    bar(0x83bcff, 0, .97, s*1.78, -.07, -6.64, .066);
    for (let k = 0; k < 5; k++) {
      const x = s*(1.29+k*.53);
      put("pillar", 0x4765a9, x, -.53, -7.54, .24, 1.62, .24);
      put("peak", 0x92e3ff, x, .43, -7.54, .29, .39, .29);
    }
    for (let i = 0; i < 23; i++) {
      const x = s*(2.45+i*.68), h = 1.27+Math.min(i,5)*random()*.95;
      const z = -3.67-random()*1.65, angle = (random()-.5)*.86;
      const width = .43+random()*.74;
      put("shard", i%2 ? 0x587cd2 : 0x4bbfdb, x, -.12, z, width, h, width, angle, .36);
      put("shard", 0xabfaff, x, -.12, z+width*.27, .071, h*.77, .052, angle);
      put("rock", 0x182856, x, -.68, z+.89, 1.83, 1.68, 1.27, angle);
      if (i%3 === 0) glow(light, x, .23, z+.72, 1.75, 2.65);
    }
    for (let i = 0; i < 41; i++) {
      const x = s*(3.77+i*.37);
      put("peak", 0x25417c, x, 3.18, -3, .71, 1+random()*1.7, .62, Math.PI+.13*s);
    }
  }
}

function toxicJungle({ put, glow, bar, random, low, light, accent }: SetBuilder) {
  // Waterfall, canopy, then the nearer lianas and bioluminescent undergrowth.
  put("block", 0x09373d, 0, -.98, -9, 65, 3.62, 1.29);
  for (let i = -3; i <= 3; i++) {
    const x = i*.96, w = .42+random()*.47;
    put("flow", 0x187d76, x, -.54, -8.3, w, 2.68, 1);
    for (let j = 0; j < 7; j++) {
      const h = .56+random()*2.18;
      put("flow", 0x4bb79d, x+(random()-.5)*w, .82-h/2, -8.26, random()*.084+.019, h, 1);
    }
    put("rock", 0x08423d, x+.44, .79, -8.27, 1-w*.76, .19+random()*.43, .56);
    put("rock", 0x0c4f48, x, -.98, -7.87, 1.49, .24+random()*.72, .63);
  }
  glow(0x43e9be, 0, -.58, -7.88, 9, 2.43);
  for (const s of sides) {
    for (let i = 0; i < 13; i++) {
      const x = (3.3+i*1.93)*s;
      put("pillar", 0x093f40, x, .44, -10.7, 1.16, 10, 1, .52*(random()-.5));
      put("rock", 0x07383d, x, 3.26, -10, 5, 2.7, 2.4);
    }
    for (let i = 0; i < 6; i++) {
      const x = (4.12+i*3.36)*s;
      bar(0x052330, x, -.32, x+s*.68, 3.88, -5.6, 1.22);
      bar(0x062531, x+s*.25, 1.88, x-s*3.5, 4.1, -5.56, .62);
      put("rock", 0x043337, x-s*1.93, 3.5, -5.34, 5.34, 1.84, 1.57);
      for (let j = 0; j < 8; j++) {
        const u = x-s*(.58+j*.38), y = 1.22+random()*1.56;
        bar(0x071f28, u, 3.7, u-.11, y, -4.9, .039);
        put("shard", 0x168350, u-.02, y+.24, -4.88, .19, .48, .13, -.55);
        put("shard", light, u-.11, y, -4.89, .105, .235, .1);
        glow(light, u-.11, y, -4.78, .78);
      }
    }
    for (let i = 0; i < 17; i++) {
      const x = (2.45+i*.83)*s, h = i%4 === 2 ? 1.35+random()*.78 : .42+random()*.85;
      const z = -3.87-random();
      put("pillar", 0x834790, x, h*.5-.59, z, h*.13, h, h*.13, s*.13);
      put("cap", i%2 ? 0xad37be : 0xd83fb3, x, h-.61, z, h*1.06, h*.66, h*1.06);
      put("pillar", 0xff9dec, x, h-.64, z, h*1.07, .069, h*1.07);
      for (const k of [-.27, .04, .19]) {
        put("rock", 0xffb1ed, x+h*k, h*(1.29-Math.abs(k)*.28)-.61, z+h*.32, .11*h, .084*h, .09*h);
      }
      glow(accent, x, h-.62, z+h*.57, h*1.87, h*1.25);
      put("rock", 0x061e2a, x, -.49, -3.02, 1.8, 1.02, 1.18);
      for (let j = 0; j < (low ? 5 : 9); j++) {
        const r = (random()-.5)*2.64, length = .26+random()*1.02;
        put("shard", j%2 ? 0x039674 : 0x106447, x-Math.sin(r)*length*.5, -.22+Math.cos(r)*length*.5, -2.91,
          .31, length, .19, r, .33);
      }
    }
  }
}

function voidDimension({ put, glow, bar, random, low, flush, accent, light }: SetBuilder) {
  for (const s of sides) {
    for (let i = 0; i < (low ? 32 : 69); i++) {
      const x = s*(2.13+random()*19), y = -.83+random()*4.83, z = -4-random()*6.6;
      const w = .064+random()**3*1.57;
      put("rock", i%2 ? 0x3d2577 : 0x7752b4, x, y, z, w, .81*w, w, random()*3, random());
      if (w > 1) glow(i%2 ? accent : light, x, y+.22, z-.36, w*2.2);
    }
  }
  const belt = flush();
  for (const s of sides) {
    for (let i = 0; i < 18; i++) {
      const x = s*(2.34+i*.91), h = .55+random()*1.17;
      put("rock", 0x281653, x, -.48, -3.7, 1.7, h, 1.33, s*.28);
      put("shard", 0x281347, x, 3.3, -4.2, 1.96, h*2.66, 1.57, s*-.4);
      if (i%4 !== 1) continue;
      const color = s < 0 ? light : accent;
      let u = x, v = 3.82;
      for (let j = 0; j < 7; j++) {
        const u2 = u+s*(j%2 ? .39 : -.61), v2 = v-random()*.66;
        bar(color, u, v, u2, v2, -3.27, .061-j*.006);
        u = u2;
        v = v2;
      }
      glow(color, x, 2.51, -3.11, 1.44, 2.82);
    }
  }
  return (time: number) => {
    belt.position.y = .18*Math.sin(time*.64);
    belt.rotation.z = .024*Math.sin(time*.43);
  };
}

function nexusCore({ put, bar, glow, light, accent, flush }: SetBuilder) {
  put("block", 0x6dfbff, 0, 0, 0, .94, .94, .94, 0, .71, .62);
  const core = flush();
  core.position.set(0, .63, -6.28);
  for (let i = 0; i < 48; i++) {
    const a = i*tau/48;
    for (const r of [1.34, 2, 2.48]) {
      const x = r*Math.sin(a), y = r*Math.cos(a);
      put("block", r === 2 ? 0x325878 : 0x173754, x, y, 0, r*.122, .32, .37, -a);
      if (i%6 !== 0) put("block", r > 2 ? accent : light, x, y, .2, r*.11, .074, .051, -a);
    }
  }
  const rotor = flush();
  rotor.position.set(0, .63, -7.2);
  put("pillar", 0x061325, 0, .63, -7.75, 5.8, .65, 5.8, 0, 0, Math.PI/2);
  for (const r of [1.84,3.29,4.48,5.5]) {
    put("orbit", r === 1.84 ? light : 0x467699, 0, .63, -7.09, r, r, r);
  }
  glow(light, 0, .63, -6.96, 4.31);
  glow(0xbffeff, 0, .63, -5.52, 6.34, .24);
  for (const s of sides) {
    for (const dy of [-1,1]) {
      const y = .63+dy*1.15, end = y+dy*.98;
      for (const color of [0x09203c, 0x27accc]) {
        const w = color === 0x09203c ? .46 : .066, z = -8.64-w;
        bar(color, s*2.2, y, s*4.8, y, z, w);
        bar(color, s*4.8, y, s*6.48, end, z, w);
        bar(color, s*6.48, end, s*34, end, z, w);
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = s*(3.65+i*2.31), z = -5.95+Math.min(i,3)*.87;
      put("block", 0x254969, x, .66, z, 1.13, 7, 1);
      put("block", 0x08192e, x, .66, z+.51, .85, 2.22, .41);
      put("block", light, x-s*.48, .66, z+.56, .053, 2.26, .093);
      for (const k of [-1,1]) {
        const y = .66+k*1.09;
        bar(0x101d36, x-s*.56, y, x+s*.25, y+k*1.13, z+.64, .41);
        bar(light, x-s*.48, y, x+s*.33, y+k*1.13, z+.87, .056);
      }
      for (let j = 0; j < 8; j++) put("block", accent, x+s*.2, -.06+j*.19, z+.73, .19, .072, .037);
      glow(0x278cff, x-s*.48, .66, z+.88, 1.3, 4);
    }
  }
  return (time: number) => {
    rotor.rotation.z = time*.21;
    core.rotation.y = time*.72;
  };
}

function platform({ put, glow, low, random, light, accent }: SetBuilder, arena: number) {
  // Sparse silhouettes beyond the playable width close the long sight lines of
  // the oblique camera without repeating the centerpiece or the detailed props.
  for (const s of sides) {
    for (let i = 0; i < 11; i++) {
      const x = s*(14+i*2.47), y = .5+random()*3.1;
      if (arena === 0 || arena === 5) {
        put("block", 0x172747, x, y-3.75, -3.71, 2.32, 7.5, 2.4);
        put("block", light, x-s*.95, y-1.4, -2.49, .11, 2.8, .05);
      } else {
        put(arena === 2 ? "shard" : "rock", palettes[arena][3], x, y-4, -4.1, 4.89, 8, 2.7, s*.23);
      }
    }
  }
  // The top is exactly y=0. The front bevel is below the fighters' contact plane.
  put("block", 0x070d20, 0, -.49, -.805, 64, .96, 3.07);
  for (let i = -17; i <= 17; i++) {
    const x = i*1.48, color = i < 0 ? light : accent;
    put("block", 0x27334d, x, -.146, .765, 1.44, .254, .079);
    put("block", 0x090e21, x, -.134, .812, 1.18, .134, .029);
    put("block", color, x, -.021, .813, 1.44, .031, .025);
    for (const s of sides) {
      put("block", 0x455270, x+s*.592, -.138, .836, .076, .22, .041, -s*.59);
      put("block", color, x+s*.435, -.134, .836, .088, .035, .02);
    }
    put("block", color, x, -.134, .836, .67, .035, .02);
    if (Math.abs(i) < 8) glow(color, x, -.045, .87, 2.6, .33);
  }
  const rain = arena === 0;
  const count = (low ? 95 : 270)*(rain ? 2 : 1);
  for (let i = 0; i < count; i++) {
    const size = .019+random()*.058;
    const color = rain ? 0x6f9bce : random() < .74 ? light : accent;
    put("dust", color, (random()-.5)*32, random()*5, -1.12-random()*5.9,
      rain ? .018 : size, rain ? size*6 : arena === 5 ? size*2.9 : size, 1);
  }
}

type Stage = (set: SetBuilder) => void | ((time: number) => void);
const stages: Stage[] = [neonDistrict, solarForge, crystalPalace, toxicJungle, voidDimension, nexusCore];
const drift = [-3.7, .78, -.53, .24, .13, -.86];

export function scenery(scene: THREE.Scene, arena: number, low: boolean) {
  if (!Number.isInteger(arena) || !stages[arena]) arena = 0;
  const root = new THREE.Group();
  root.name = "Candle Clash scenery";
  const set = builder(root, arena, low, stagePulse(scene));
  const animate = stages[arena](set);
  platform(set, arena);
  set.flush();

  const { uniforms: u, light } = set;
  const ambient = new THREE.HemisphereLight(0xcbdcff, 0x4b4772, .44);
  const rim = new THREE.DirectionalLight(light, .62);
  rim.position.set(-1, 2, -4);
  root.add(ambient, rim);
  scene.add(root);
  const target = new THREE.Color();
  let disposed = false;
  return {
    update(dt: number, event?: string, reduced = false): void {
      // The view also supplies dt=0 for reduced motion. In that case only the
      // static event tint changes; neither the environment nor its clock moves.
      if (disposed || (!reduced && !(dt > 0))) return;
      const color = event ? signals.get(event) : undefined;
      const blend = reduced ? 1 : 1-Math.exp(-dt*8);
      u.signalColor.value.lerp(target.setHex(color ?? light), blend);
      u.energy.value += ((color ? 1 : 0)-u.energy.value)*blend;
      if (!reduced) {
        const step = event === "freeze" ? 0 : dt;
        u.clockTime.value += step;
        const speed = event === "bull" ? 2.25 : event === "bear" ? -2.65 :
          event === "storm" ? -4.6 : event === "reversal" ? -drift[arena]*2.5 : drift[arena];
        u.travel.value += speed*step;
        u.wind.value += (event === "storm" ? -3.6 : arena === 0 ? -.75 : .047)*step;
        animate?.(u.clockTime.value);
      }
      ambient.color.setHex(0xcbdcff).lerp(u.signalColor.value, u.energy.value*.28);
      rim.color.copy(u.signalColor.value);
      rim.intensity = .62+.34*u.energy.value+.045*Math.sin(u.clockTime.value*1.4);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      const materials = new Set<THREE.Material>();
      const geometries = new Set<THREE.BufferGeometry>();
      root.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        if (object instanceof THREE.InstancedMesh) object.dispose();
        geometries.add(object.geometry);
        materials.add(object.material);
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      rim.dispose();
      ambient.dispose();
      root.clear();
    },
  };
}
