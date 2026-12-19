import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, PointLight, Quaternion,
  RingGeometry, Vector3, type Scene,
} from "three";

/** A short, bounded trail sampled at the actual bone, and a reusable impact
 * burst. Nothing here knows how much damage an attack is worth. */
export function contacts(scene: Scene, lite: boolean) {
  const count = lite ? 9 : 20;
  const material = () => new MeshBasicMaterial({
    blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
  });
  const ring = new Mesh(new RingGeometry(.83, 1, 36), material());
  const shield = new Mesh(new IcosahedronGeometry(1, 1), material());
  const bolt = new Mesh(new OctahedronGeometry(1, 1), material());
  shield.material.wireframe = true;
  shield.material.color.setHex(0x56eaff);
  shield.scale.set(.33,.83,.76);
  const flecks = new InstancedMesh(new OctahedronGeometry(1), material(), count);
  const flash = new PointLight(0xffffff, 0, 3.6);
  const trail = new BufferGeometry();
  const ribbon = new Mesh(trail, material());
  const steps = 7;
  const points = new Float32BufferAttribute(new Float32Array(steps * 6), 3).setUsage(DynamicDrawUsage);
  trail.setAttribute("position", points);
  const indices = [];
  for (let i = 0; i < (steps - 1) * 2; i += 2) indices.push(i,i+1,i+2, i+2,i+1,i+3);
  trail.setIndex(indices);
  flecks.frustumCulled = ribbon.frustumCulled = false;
  shield.visible = bolt.visible = ribbon.visible = ring.visible = flecks.visible = false;
  scene.add(ring, flecks, ribbon, shield, bolt);
  if (!lite) scene.add(flash);
  const offset = new Vector3(), scale = new Vector3(), rot = new Quaternion(), matrix = new Matrix4();
  const axis = new Vector3(0,0,1);
  let life = 1, power = 1;
  function hit(point: Vector3, color: number, blocked: boolean, heavy: boolean) {
    life = 0;
    power = heavy ? 1.35 : 1;
    flash.color.setHex(blocked ? 0x4deeff : color);
    flash.position.copy(point);
    flash.position.z += .5;
    ring.position.copy(flash.position);
    flecks.position.copy(flash.position);
    ring.rotation.y = blocked ? .88 : .24;
    ring.material.color.copy(flash.color);
    flecks.material.color.copy(flash.color).lerp(new Color(0xffffff), .42);
  }
  function update(dt: number, point: Vector3 | undefined, tint: number) {
    if (point) {
      const n = ribbon.visible ? 1 : steps;
      points.array.copyWithin(6, 0, (steps - 1) * 6);
      for (let i = 0; i < n; i++) {
        points.setXYZ(i*2, point.x, point.y + .074, point.z);
        points.setXYZ(i*2+1, point.x, point.y - .074, point.z);
      }
      points.needsUpdate = true;
      ribbon.material.color.setHex(tint);
      ribbon.material.opacity = .52;
    }
    ribbon.visible = !!point;
    life = Math.min(1, life + dt / .32);
    ring.visible = flecks.visible = life < 1;
    flash.intensity = 6 * Math.max(0, 1 - life * 2.5);
    if (!ring.visible) return;
    const fade = 1 - life;
    ring.scale.setScalar((.08 + .55 * (1 - fade ** 3)) * power);
    ring.material.opacity = fade ** 2;
    flecks.material.opacity = fade;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4, d = (.24 + (i % 7) * .082) * power * (1 - fade ** 2);
      offset.set(Math.cos(a)*d, Math.sin(a)*d - .3*life*life, Math.sin(4*a)*d*.52);
      rot.setFromAxisAngle(axis, a);
      scale.set(.17 * power * fade, .028, .024);
      flecks.setMatrixAt(i, matrix.compose(offset,rot,scale));
    }
    flecks.instanceMatrix.needsUpdate = true;
  }
  function ward(x: number, intensity: number) {
    shield.visible = intensity > 0;
    shield.position.set(x,1.06,0);
    shield.material.opacity = .39 * intensity;
  }
  function projectile(location: Vector3, color: number, power: number) {
    bolt.visible = power > 0;
    if (!bolt.visible) return;
    bolt.position.copy(location);
    bolt.material.color.setHex(color);
    bolt.scale.set(.51*power, .13*power, .13*power);
    bolt.rotation.x = location.x*3;
  }
  return { hit, ward, projectile, update, dispose() {
    for (const m of [ring, flecks, ribbon, shield, bolt]) {
      m.removeFromParent();
      m.material.dispose();
      m.geometry.dispose();
    }
    flash.removeFromParent();
    flash.dispose();
    flecks.dispose();
  }};
}
