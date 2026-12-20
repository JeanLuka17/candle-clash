// node app/scripts/forge-check.mjs [ids...] — Node 22.18+ for native TS loading.
// Read the on-disk binaries through the same parser and animator as the arena.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { animator } from "../src/three/motion.ts";
import { rig } from "./forge-geometry.mjs";

const clips=["idle","walk","jab","cross","kick","smash","dive","rising","block","dodge",
  "hit","stagger","fall","counter","combo","special","ultimate","synergy","transform","win","lose"];
const ids=process.argv.length>2 ? process.argv.slice(2).map(Number) : Array.from({length:12},(_,i)=>i);
const loader=new GLTFLoader(), v=new Vector3(), rest=new Vector3();
let totalBytes=0, totalFaces=0;
for(const id of ids) {
  const data=readFileSync(new URL(`../public/rigs/${id}.glb`,import.meta.url));
  const {scene}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),"");
  const root=clone(scene), meshes=[];
  root.updateMatrixWorld(true);
  root.traverse(node=>{if(node.isSkinnedMesh) meshes.push(node);});
  assert.deepEqual(meshes.map(m=>m.material.name).sort(),["Armor","Carbon","Glow"]);
  assert(meshes.find(m=>m.material.name==="Glow").material.emissive.getHex()>0);
  for(const [name,parent,x,y,z] of rig) {
    const bone=root.getObjectByName(name);
    assert(bone.isBone && bone!==scene.getObjectByName(name));
    assert.equal(bone.quaternion.w,1);
    if(parent) assert.equal(bone.parent.name,parent);
    assert(bone.getWorldPosition(v).distanceTo(rest.set(x,y,z).multiplyScalar(.001))<1e-6,name);
  }
  const samples=new Map(), soles=[Infinity,Infinity];
  let faces=0, height=0, blended=0, headArmor=0;
  for(const mesh of meshes) {
    const {position,normal,skinIndex,skinWeight,color}=mesh.geometry.attributes;
    const {bones}=mesh.skeleton;
    assert.deepEqual(bones.map(b=>b.name),rig.map(([name])=>name));
    assert.equal(color.count,position.count);
    assert(mesh.geometry.index.array.every(i=>i<position.count));
    faces+=mesh.geometry.index.count/3;
    for(let i=0;i<position.count;i++) {
      assert(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.007);
      const a=skinWeight.getX(i), b=skinWeight.getY(i);
      assert(Math.abs(a+b-1)<1e-6);
      if(a && b) blended++;
      rest.fromBufferAttribute(position,i);
      mesh.getVertexPosition(i,v);
      assert(v.distanceTo(rest)<1e-6,`Invalid bind matrix: ${mesh.name}`);
      height=Math.max(height,v.y);
      const bone=bones[a>b?skinIndex.getX(i):skinIndex.getY(i)];
      assert.equal(root.getObjectByName(bone.name),bone);
      if(bone.name==="Head" && mesh.material.name==="Armor") headArmor++;
      if(bone.name.startsWith("Foot")) {
        const foot=bone.name==="FootL"?0:1;
        soles[foot]=Math.min(soles[foot],v.y);
      }
      // Follow a distal rigid vertex on each bone to catch unbound clones.
      if(a===1||b===1) {
        const local=bone.worldToLocal(v.clone()), radius=local.length();
        if(radius>(samples.get(bone)?.radius??0)) samples.set(bone,{mesh,i,local,radius});
      }
    }
  }
  assert.equal(samples.size,15);
  if(id<5) assert(headArmor>0,`${id}: head has no tintable armor`);
  assert(soles.every(y=>Math.abs(y)<1e-6));
  assert(height>1.95 && height<2.3 && blended>0);
  const motion=animator(root,id);
  for(const clip of clips) {
    motion.play(clip,1,0);
    motion.update(.4);
    root.updateMatrixWorld(true);
    for(const [bone,{mesh,i,local}] of samples) {
      mesh.getVertexPosition(i,v);
      assert(v.distanceTo(bone.localToWorld(rest.copy(local)))<1e-5,`${id} ${clip} ${bone.name}`);
    }
    if(clip==="jab") assert(root.getObjectByName("HandL").getWorldPosition(v).z>.5);
    if(clip==="kick") assert(root.getObjectByName("FootR").getWorldPosition(v).y>1);
  }
  motion.dispose();
  totalBytes+=data.length;
  totalFaces+=faces;
  console.log(`${id}: ${height.toFixed(3)} high, ${blended} blended vertices, ${faces} tris, ${data.length} bytes`);
}
console.log(`OK: ${ids.length} rigs × ${clips.length} clips; ${totalFaces} triangles, ${totalBytes} bytes.`);
