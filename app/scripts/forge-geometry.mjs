// The forge works in millimetres, in bind space. Profiles and plates are
// designed on the character's left (+X); reflect their winding for the right.
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
export const add = (a,b,k=1) => [a[0]+b[0]*k, a[1]+b[1]*k, a[2]+b[2]*k];
export const sub = (a,b) => add(a,b,-1);
export const mul = (a,k) => [a[0]*k,a[1]*k,a[2]*k];
export const mix = (a,b,t) => add(a,sub(b,a),t);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const unit = a => mul(a,1/(Math.hypot(...a)||1));
const average = pts => mul(pts.reduce((a,b)=>add(a,b),[0,0,0]),1/pts.length);
function facing(pts,axis) {
  let normal=[0,0,0];
  for(let i=0;i<pts.length;i++) normal=add(normal,cross(pts[i],pts[(i+1)%pts.length]));
  return dot(normal,axis)<0 ? [...pts].reverse() : pts;
}
const clamp = x => Math.min(1,Math.max(0,x));
const tau = Math.PI*2;

export const rig = [
  ["Hips",null,0,900,0], ["Chest","Hips",0,1100,0], ["Head","Chest",0,1580,0],
];
for (const s of [1,-1]) {
  const side = s>0 ? "L" : "R";
  rig.push(
    ["Arm"+side,"Chest",360*s,1480,0], ["Fore"+side,"Arm"+side,360*s,1120,0],
    ["Hand"+side,"Fore"+side,360*s,790,0], ["Thigh"+side,"Hips",190*s,880,0],
    ["Shin"+side,"Thigh"+side,190*s,480,0], ["Foot"+side,"Shin"+side,190*s,110,0],
  );
}

// Base colours follow the original sprite palette; the secondary accents
// stay independent of the tint on Armor.
const swatches = [
  "Helion fff1ff e4a6ff 9348fc 431593 2a256c 31fff4 f75aff",
  "Aurum fffde3 ffe593 ffab17 a64904 543340 fff04a ff7716",
  "Etherion f4ffff 9cfaff 3086ff 233bcc 351e80 57faff 9a8aff",
  "Blitz fff9dd ffd462 ff771d c02811 72182a 4eefff ff392a",
  "Virox fcffb0 d8ff27 67dc0e 00804a 084854 ff2897 c7ff16",
  "NEXUS ffdada ff829d ee153d 92092c 411943 ff164c b998ff",
  "Frostfang ffffff ebffff 98e2ff 3670a1 2e4774 2bfaff 509bff",
  "Venom fff3ff eda9ff ac39cb 581072 322052 e7ff38 ff428a",
  "Raijin fffedb ffef68 ffb716 c25208 6c2b25 36dbff fff837",
  "Titan f5f5ff bbb3ea 60558c 332753 211535 ff591c ffac30",
  "Nyx f1fffe 81ffec 0cc5b1 126084 272865 53ffcb ba72ff",
  "Kitsu fff2f5 ffb6c7 ff386a bb0e47 641653 ffcc42 ffffda",
];
export function paint(hex, material=1) {
  const rgb = hex.match(/../g).map(h=>{
    const v = parseInt(h,16)/255;
    return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
  });
  return {rgb,material};
}
export const tone = (c,k) => ({rgb:mul(c.rgb,k),material:c.material});
export const ink = paint("090b1f"), rubber = paint("191c36"), iron = paint("353857");
export const gun = paint("555b83"), steel = paint("a6b8dc"), silver = paint("e2edff"), white = paint("ffffff");
export const palette = {};
let mirror, skin, parts;
export function begin(id) {
  const [name,pearl,light,main,shade,bounce,neon,alt] = swatches[id].split(" ");
  Object.assign(palette, {
    id,name, pearl:paint(pearl,0),light:paint(light,0),main:paint(main,0),
    shade:paint(shade,0),bounce:paint(bounce,0),glow:paint(neon,2),
    hot:paint("fffaff",2),alt:paint(alt),
  });
  mirror=1;
  parts=["Armor","Carbon","Glow"].map(name=>({name,vertices:[],indices:[]}));
  bind("Hips");
}
// Keep fur, the crown and species markings independent of cosmetic tints.
export function fixedColors() {
  for(const [name,c] of Object.entries(palette)) {
    if(c.material===0) palette[name]={...c,material:1};
  }
}
export function sides(draw) {
  const prev = skin;
  for (mirror of [1,-1]) draw(mirror);
  mirror=1;
  skin=prev;
}
// Plates follow one joint rigidly. The undersuit can cross a joint and
// interpolates between its lower and upper bones over a specified interval.
export function bind(bone,upper,low,high) {
  function index(name) {
    const i=rig.findIndex(([n])=>n===name || n===name+(mirror>0?"L":"R"));
    if (i<0) throw new Error(`Unknown bone: ${name}`);
    return i;
  }
  const a=index(bone), b=upper ? index(upper) : 0;
  skin = y => {
    const w=upper ? Math.round(255*clamp((y-low)/(high-low))) : 0;
    return [w===255?0:a,w===0?0:b,255-w,w];
  };
}

function vertex(pos,c,normal=[0,0,0]) {
  if(!pos.slice(0,3).every(Number.isFinite)) throw new Error(`Invalid vertex: ${pos}`);
  const part=parts[c.material];
  const v={pos:[mirror*pos[0],pos[1],pos[2]],color:c.rgb,skin:skin(pos[1]),
    normal:[normal[0]*mirror,normal[1],normal[2]],index:part.vertices.length};
  part.vertices.push(v);
  return v;
}
function triangle(m,a,b,c,smooth=false) {
  const n=cross(sub(b.pos,a.pos),sub(c.pos,a.pos));
  if (dot(n,n)<1e-8) return;
  if (smooth) for (const v of [a,b,c]) v.normal=add(v.normal,n,mirror);
  parts[m].indices.push(a.index,mirror>0?b.index:c.index,mirror>0?c.index:b.index);
}
function flat(pts,c) {
  let n=[0,0,0];
  for(let i=1;i<pts.length-1;i++) n=add(n,cross(sub(pts[i],pts[0]),sub(pts[i+1],pts[0])));
  if(dot(n,n)<1e-8) return;
  const vs=pts.map(p=>vertex(p,c,n));
  for(let i=1;i<vs.length-1;i++) triangle(c.material,vs[0],vs[i],vs[i+1]);
}

// A closed skin through sections. Adjacent stations share normals; caps,
// trim breaks and the planes of the hammered armour retain their hard edges.
function surface(rings,c) {
  let prev, lastColor;
  for(let j=0;j<rings.length;j++) {
    const [pts,tint]=rings[j], color=tint||c;
    const vs=pts.map(p=>vertex(p,color));
    if(prev) {
      if(lastColor.material!==color.material) throw new Error("A loft needs one material");
      for(let i=0;i<vs.length;i++) {
        const k=(i+1)%vs.length;
        triangle(c.material,prev[i],prev[k],vs[k],true);
        triangle(c.material,prev[i],vs[k],vs[i],true);
      }
    }
    if(j===0) flat([...pts].reverse(),tone(color,.6));
    if(j===rings.length-1) flat(pts,color);
    prev=vs; lastColor=color;
  }
}
// Horizontal sections [height, x, z, halfWidth, halfDepth, colour?, forwardDrop?, sideRise?].
export function loft(rows,c,n=10,power=.78) {
  if(rows[0][0]>rows.at(-1)[0]) rows=[...rows].reverse();
  const shape=t=>Math.sign(t)*Math.pow(Math.abs(t),power);
  surface(rows.map(([y,x,z,w,d,color,dy=0,tilt=0])=>[
    Array.from({length:n},(_,i)=>{
      const u=shape(Math.sin(i*tau/n)), v=shape(Math.cos(i*tau/n));
      return [x+w*u,y+dy*v+tilt*u,z+d*v];
    }),color,
  ]),c);
}

// A transported elliptical cross-section avoids twist at the bends in a
// horn, digit or tail. Rows: [x,y,z,radius across ref,other radius?,colour?].
export function sweep(rows,c,n=8,ref=X) {
  let u=ref;
  surface(rows.map((p,j)=>{
    const t=unit(sub(rows[Math.min(rows.length-1,j+1)],rows[Math.max(0,j-1)]));
    if(Math.abs(dot(u,t))>.999) u=Math.abs(t[1])<.9 ? Y : Z;
    const v=unit(cross(t,u));
    u=unit(cross(v,t));
    return [Array.from({length:n},(_,i)=>add(add(p,u,p[3]*Math.cos(i*tau/n)),v,(p[4]??p[3])*Math.sin(i*tau/n))),p[5]];
  }),c);
}

// Riveted, ridged plates: vertices define the outer lip in 3D. The direction
// is the exposed side; the back sinks into the adjoining form by `depth`.
export function plate(pts,c,depth=16,dir=Z,bevel=.21,peak) {
  const axis=unit(dir);
  pts=facing(pts,axis);
  const back=pts.map(p=>add(p,axis,-depth));
  const center=peak||add(average(pts),axis,depth*.48);
  const edge=pts.map(p=>add(mix(p,center,bevel),axis,depth*.24));
  const wall=tone(c,.36);
  for(let i=0;i<pts.length;i++) {
    const k=(i+1)%pts.length;
    flat([pts[i],back[i],back[k],pts[k]],wall);
    const side=unit(cross(sub(pts[k],pts[i]),axis));
    flat([pts[i],pts[k],edge[k],edge[i]],tone(c,1.12+side[1]*.76));
    flat([edge[i],edge[k],center],tone(c,.94+side[1]*.23+side[0]*.12));
  }
  flat(back.reverse(),wall);
}
export function inlay(pts,c,dir=Z) {
  pts=facing(pts,dir);
  // Start the fan at the notch of a chevron, never across its open edge.
  if(pts.length>3) {
    const n=pts.length;
    const i=pts.findIndex((p,j)=>dot(cross(sub(p,pts[(j+n-1)%n]),sub(pts[(j+1)%n],p)),dir)<0);
    if(i>0) pts=[...pts.slice(i),...pts.slice(0,i)];
  }
  flat(pts,c);
}

// A diamond-edged blade with a raised spine and a second, inlaid channel.
export function blade(root,tip,width,depth,c,face=Z,stripe) {
  const axis=unit(sub(tip,root)), across=unit(cross(axis,face)), out=unit(cross(across,axis));
  const waist=mix(root,tip,.39);
  const rim=[add(root,across,-width*.48),add(root,across,width*.48),
    add(waist,across,width),tip,add(waist,across,-width*.76)];
  const ridge=add(waist,out,depth);
  const bottom=add(waist,out,-depth*.8);
  for(let i=0;i<rim.length;i++){
    const a=rim[i], b=rim[(i+1)%rim.length];
    flat([a,b,ridge],tone(c,[.62,1,1.48,.68,.46][i]));
    flat([b,a,bottom],tone(c,[.42,.68,1,.47,.34][i]));
  }
  if(stripe) {
    const start=mix(ridge,rim[2],.45);
    inlay([mix(start,root,.02),ridge,mix(ridge,tip,.91)].map(p=>add(p,out,1.5)),stripe,out);
  }
}
export function port(pos,r,dir,c=palette.glow,n=8) {
  const d=unit(dir);
  const ring=(sections,base)=>sweep(sections.map(([s,w,t])=>[...add(pos,d,s*r),w*r,w*r,t]),base,n);
  ring([[-.46,.78],[0,1,iron],[.18,.87,steel],[.2,.64,rubber],[.23,.54,ink]],rubber);
  ring([[.224,.48],[.31,.39]],c);
}

// GLB 2.0, little-endian, no external buffers, images, decoder or Node DOM.
// Keep the 3 primitives indexed, with byte colours, joints and unit weights.
export function encode() {
  const nodes=rig.map(([name,parent,x,y,z])=>{
    const p=rig.find(([n])=>n===parent);
    const children=rig.flatMap(([,par],j)=>par===name?[j]:[]);
    return {name,translation:mul(sub([x,y,z],p?p.slice(2):[0,0,0]),.001),
      ...(children.length ? {children} : {})};
  });
  nodes.push({name:palette.name,mesh:0,skin:0});
  const accessors=[],bufferViews=[],chunks=[];
  let size=0,triangles=0,vertices=0;
  function append(data) {
    chunks.push(data);
    size+=data.byteLength;
    if(size%4) append(Buffer.alloc(4-size%4));
  }
  function field(data,type,extra={}) {
    const componentType=data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 :
      data instanceof Int8Array ? 5120 : 5121;
    // KHR_mesh_quantization: normal XYZ fits in 3 signed bytes plus alignment.
    const padded=componentType===5120;
    const count=data.length/(padded?4:{VEC3:3,VEC4:4,SCALAR:1,MAT4:16}[type]);
    const bufferView=bufferViews.length;
    const layout=type==="MAT4"?{}:{target:type==="SCALAR"?34963:34962};
    if(padded) layout.byteStride=4;
    bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength,...layout});
    append(Buffer.from(data.buffer));
    return accessors.push({bufferView,type,componentType,count,...extra})-1;
  }
  const inverseBindMatrices=field(new Float32Array(rig.flatMap(([,,x,y,z])=>
    [1,0,0,0,0,1,0,0,0,0,1,0,-x/1000,-y/1000,-z/1000,1])),"MAT4");
  const primitives=parts.map(({vertices:vs,indices},material)=>{
    if(vs.length>65535 || !indices.length) throw new Error(`Invalid primitive ${material}`);
    triangles+=indices.length/3;
    vertices+=vs.length;
    const positions=new Float32Array(vs.flatMap(v=>mul(v.pos,.001)));
    const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
    positions.forEach((v,i)=>{
      min[i%3]=Math.min(min[i%3],v);
      max[i%3]=Math.max(max[i%3],v);
    });
    const byte=x=>Math.round(clamp(x)*255);
    const normals=new Int8Array(vs.flatMap(v=>{
      const n=dot(v.normal,v.normal)>0?unit(v.normal):Y;
      return [...n.map(x=>Math.round(127*x)),0];
    }));
    return {material,attributes:{
      POSITION:field(positions,"VEC3",{min,max}),
      NORMAL:field(normals,"VEC3",{normalized:true}),
      COLOR_0:field(new Uint8Array(vs.flatMap(v=>[...v.color.map(byte),255])),"VEC4",{normalized:true}),
      JOINTS_0:field(new Uint8Array(vs.flatMap(v=>[v.skin[0],v.skin[1],0,0])),"VEC4"),
      WEIGHTS_0:field(new Uint8Array(vs.flatMap(v=>[v.skin[2],v.skin[3],0,0])),"VEC4",{normalized:true}),
    },indices:field(new Uint16Array(indices),"SCALAR")};
  });
  const materials=parts.map(({name},i)=>({
    name,pbrMetallicRoughness:{metallicFactor:[.36,.28,0][i],roughnessFactor:[.34,.48,.26][i]},
    ...(i===2?{emissiveFactor:palette.glow.rgb,extensions:{KHR_materials_emissive_strength:{emissiveStrength:1.6}}}:{}),
  }));
  const gltf={
    asset:{version:"2.0",generator:"Candle Clash Forge"},scene:0,scenes:[{nodes:[0,rig.length]}],
    extensionsUsed:["KHR_materials_emissive_strength","KHR_mesh_quantization"],
    extensionsRequired:["KHR_mesh_quantization"],nodes,meshes:[{name:palette.name,primitives}],
    skins:[{skeleton:0,joints:rig.map((_,i)=>i),inverseBindMatrices}],
    materials,accessors,bufferViews,buffers:[{byteLength:size}],
  };
  const text=Buffer.from(JSON.stringify(gltf));
  const json=Buffer.alloc(Math.ceil(text.length/4)*4,32);
  text.copy(json);
  const words=(...values)=>Buffer.from(new Uint32Array(values).buffer);
  const glb=Buffer.concat([words(0x46546c67,2,28+size+json.length,json.length,0x4e4f534a),
    json,words(size,0x004e4942),...chunks]);
  return {glb,vertices,triangles};
}
