// node app/scripts/forge.mjs         — forge the complete roster
// node app/scripts/forge.mjs 1 5     — forge individual guardians by id
import { mkdirSync, writeFileSync } from "node:fs";
import { begin,encode,fixedColors,palette } from "./forge-geometry.mjs";
import { body } from "./forge-body.mjs";
import { head } from "./forge-heads.mjs";
import { back } from "./forge-backs.mjs";

const dir=new URL("../public/rigs/",import.meta.url);
mkdirSync(dir,{recursive:true});
const ids=process.argv.length>2 ? process.argv.slice(2).map(Number) : [1,5,0,2,3,4,6,7,8,9,10,11];
for(const id of ids) {
  if(!Number.isInteger(id)||id<0||id>11) throw new RangeError(`Invalid fighter id: ${id}`);
  begin(id);
  body();
  back();
  // Playable guardians share their skin palette across armor and head.
  if(id>=5) fixedColors();
  head();
  const {glb,vertices,triangles}=encode();
  writeFileSync(new URL(`${id}.glb`,dir),glb);
  console.log(`${id} ${palette.name}: ${vertices} vertices, ${triangles} triangles, ${glb.length} bytes`);
}
