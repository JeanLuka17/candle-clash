import {
  AdditiveBlending, CircleGeometry, Color, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, RingGeometry, SkinnedMesh, type Object3D, type Material,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { animator } from "./motion";

// Cache the immutable, authored geometry. A mirror match still needs two
// skeletons and independent materials, actions, blend weights and time.
const loader = new GLTFLoader();
const catalogue = new Map<number, Promise<Group>>();
export const hues = [
  0xff9340, 0xffc545, 0x65dcff, 0xff7941, 0xbaff39, 0xff4467,
  0x89f5ff, 0xb5f535, 0xffce45, 0xcf9cff, 0xe468ff, 0xff77a8,
];
const trim = [0, 0x57bdff, 0xbd80ff, 0xffb52a, 0xff4345];
const lights = [0, 0xafffff, 0xff97ff, 0xffef91, 0x67fff7];

export function model(id: number) {
  const cached = catalogue.get(id);
  if (cached) return cached;
  const pending = loader.loadAsync(`/rigs/${id}.glb`).then(({scene}) => {
    if (!scene.getObjectByName("Hips") || !scene.getObjectByName("Head"))
      throw new Error(`Invalid guardian rig: ${id}`);
    return scene;
  }).catch(error => {
    catalogue.delete(id);
    throw error;
  });
  catalogue.set(id, pending);
  return pending;
}

export function actor(template: Group, id: number, rank = 0) {
  const root = clone(template);
  // Resolve attachment points once per clone, not once per frame per effect.
  const joints = {
    Head: root.getObjectByName("Head")!,
    HandL: root.getObjectByName("HandL")!, HandR: root.getObjectByName("HandR")!,
    FootL: root.getObjectByName("FootL")!, FootR: root.getObjectByName("FootR")!,
  };
  const pivot = new Group();
  const skin = id < 5 ? rank : 0;
  const color = lights[skin] || hues[id];
  const materials = new Map<Material, Material>();
  let armor: MeshStandardMaterial | undefined;
  const powered = new Color(color), baseline = new Color();
  function costume(source: Material): Material {
    const existing = materials.get(source);
    if (existing) return existing;
    const mat = source.clone();
    if (mat instanceof MeshStandardMaterial) {
      // Body and head share Armor, while neutral details retain their contrast.
      if (/armor/i.test(mat.name)) {
        armor = mat;
        if (skin) {
          // Tint brightness rather than multiplying complementary RGB values
          // (e.g. blue Steel over orange plates would otherwise turn black).
          mat.onBeforeCompile = shader => {
            shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", `
              #include <color_vertex>
              float value = max(vColor.r, max(vColor.g, vColor.b));
              vColor.rgb = vec3(value * .88) + .12 * vColor.rgb;`);
          };
          mat.color.setHex(trim[skin]).multiplyScalar(1.55);
          mat.emissive.setHex(trim[skin]).multiplyScalar(.06);
          mat.metalness = .32;
          mat.roughness = .35;
        }
        baseline.copy(mat.emissive);
      }
      if (skin && /glow/i.test(mat.name)) mat.emissive.setHex(color);
    }
    materials.set(source, mat);
    return mat;
  }
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.frustumCulled = false;
    node.material = Array.isArray(node.material) ? node.material.map(costume) : costume(node.material);
  });
  const motion = animator(root, id);
  const shadow = new Mesh(new CircleGeometry(.66, 32), new MeshBasicMaterial({
    color: 0x000216, transparent: true, opacity: .66, depthWrite: false,
  }));
  const rim = new Mesh(new RingGeometry(.635, .655, 48), new MeshBasicMaterial({
    color, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: .68,
  }));
  for (const m of [shadow, rim]) {
    m.rotation.x = -Math.PI / 2;
    m.position.y = .016;
    m.scale.y = .68;
  }
  pivot.add(root, shadow, rim);
  function charge(power: number) {
    root.scale.setScalar(1 + .085 * power);
    armor?.emissive.copy(baseline).lerp(powered, power * .5);
  }
  function dispose() {
    motion.dispose();
    root.traverse((object: Object3D) => {
      if (object instanceof SkinnedMesh) object.skeleton.dispose();
    });
    for (const mat of materials.values()) mat.dispose();
    for (const mesh of [shadow, rim]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    pivot.removeFromParent();
  }
  return {id, rank, pivot, root, joints, motion, color, rim, charge, dispose};
}
export type Actor = ReturnType<typeof actor>;
