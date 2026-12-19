import { X,Y,Z,add,mix,unit,sub,bind,sides,loft,sweep,plate,blade,port,
  ink,rubber,iron,gun,steel,silver,palette as p } from "./forge-geometry.mjs";

function whip() {
  bind("Hips");
  const path=[[0,910,-80,46],[0,867,-221,39],[0,805,-346,32],[0,781,-501,29],
    [0,803,-638,29],[0,869,-743,28],[0,974,-799,27],[0,1114,-805,27],
    [0,1257,-771,26],[0,1394,-759,26],[0,1501,-785,24],[0,1595,-779,25],
    [0,1672,-744,28]];
  sweep(path,p.main);
  if(p.id===1) {
    blade([0,1591,-783],[0,1904,-646],91,39,p.main,X,p.glow);
    blade([-14,1648,-765],[-15,1848,-675],55,31,p.main,[-1,0,0],p.glow);
  } else {
    for(let i=2;i<path.length;i++) {
      const a=path[i-1],b=path[i];
      sweep([[...mix(a,b,.3),a[3]+2],[...mix(a,b,.56),a[3]+2]],ink,7);
    }
    const bolt=[[0,1532,-867],[0,1688,-814],[0,1674,-902],[0,1957,-645],
      [0,1764,-712],[0,1799,-607]].map(a=>add(a,X,16));
    plate(bolt,p.alt,32,X,.08,[37,1734,-770]);
    blade([0,1672,-744],[0,1924,-669],48,32,p.glow,X);
    blade([0,1562,-850],[0,1758,-735],34,24,p.glow,[-1,0,0]);
  }
}

function turbines() {
  sides(()=>{
    port([159,1394,-182],112,[.48,0,-1]);
    for(const [i,tip] of [[0,[291,2121,-438]],[1,[541,2010,-636]],
      [2,[736,1616,-785]],[3,[719,1056,-710]]]) {
      const root=[161,1401-i*23,-150];
      const dir=[.68,0,.75];
      blade(root,tip,117,82,iron,dir,p.glow);
      blade(add(root,[56,0,29]),mix(tip,root,.14),68,54,p.main,dir,p.glow);
      blade(add(root,[-39,0,-43]),mix(tip,root,.06),74,47,gun,[-.68,0,-.75],p.main);
    }
  });
}

function wings() {
  sides(()=>{
    sweep([[99,1345,-93,81],[275,1497,-257,102],[379,1658,-354,88],
      [494,1818,-478,71],[521,1944,-537,39]],p.shade,7);
    // Each primary feather has an exposed keel and a shorter overlapping covert.
    const tips=[[401,2174,-496],[659,2186,-731],[890,2017,-840],[981,1770,-904],
      [959,1509,-963],[927,1251,-927],[793,990,-871],[670,738,-798],[484,594,-670]];
    for(const [i,tip] of tips.entries()) {
      const root=[178+Math.min(i,3)*58,1506-i*61,-183-i*26];
      const dir=[.63,0,.83];
      blade(root,tip,111,71,i%2?p.main:p.shade,dir,p.glow);
      blade(add(root,[20,0,39]),add(mix(root,tip,.73),[38,24,35]),85,58,p.main,dir,
        i%2?p.alt:p.light);
      blade(add(root,[-32,0,-23]),mix(root,tip,.91),84,47,p.main,[-.6,0,-1],p.glow);
    }
    port([294,1435,-304],94,[.52,0,-1],p.glow,6);
  });
}

function crystals() {
  sides(()=>{
    const tips=[[188,2172,-463],[379,2224,-740],[594,2012,-908],[763,1652,-941],
      [772,1338,-821],[651,1119,-698]];
    for(const [i,tip] of tips.entries()) {
      const root=[126,1371-i*37,-163];
      blade(root,tip,132,106,p.main,[.7,.25,1],p.glow);
      blade(add(root,[68,28,26]),add(mix(root,tip,.78),[54,-30,20]),78,57,p.light,[.7,.25,1],p.alt);
    }
  });
  bind("Hips");
  const tail=[[0,942,-70,114],[0,880,-257,101],[0,786,-414,83],[0,740,-565,73],
    [0,767,-749,57],[0,845,-889,48],[0,963,-935,31],[0,1108,-929,2]];
  sweep(tail,p.main,9);
  for(let i=2;i<7;i++) blade(tail[i],add(tail[i],[0,143,-54]),44,32,p.light,X,p.glow);
}

function rockets() {
  sides(()=>{
    const a=[142,1314,-103], b=[286,1638,-546];
    const axis=unit(sub(b,a)), at=t=>mix(a,b,t);
    const pipe=(rows,c)=>sweep(rows.map(([t,r,color])=>[...at(t),r,r,color]),c,10);
    pipe([[0,70],[.39,113],[.84,105,gun],[1,116],[1.04,108,steel]],iron);
    pipe([[.07,71,p.shade],[.25,132],[.72,133],[.78,117,p.light]],p.main);
    pipe([[.38,136],[.44,136]],p.alt);
    pipe([[.93,116],[.96,119]],p.glow);
    pipe([[1.04,95],[1.16,73],[1.2,43],[1.48,2]],p.alt);
    pipe([[1.05,64],[1.26,39],[1.38,1]],p.light);
    port(add(at(.59),X,126),55,X);
    blade(add(at(.48),X,93),add(at(.97),X,221),72,37,p.main,[.8,.6,1],p.glow);
    blade(add(at(1),Y,70),add(at(1.36),Y,42),32,21,p.light,axis);
  });
  bind("Hips");
  sweep([[0,930,-79,65],[0,812,-248,79],[0,774,-463,88],[0,808,-636,93],
    [0,897,-730,92],[0,1002,-741,84],[0,1086,-681,72]],p.main,10);
  sweep([[0,1015,-725,83],[0,1084,-676,78],[0,1104,-574,59],
    [0,1065,-492,41],[0,1011,-454,2]],silver,10);
}

function tanks() {
  sides(()=>{
    const bottom=[181,1123,-277], top=[271,1772,-409];
    const axis=unit(sub(top,bottom));
    const pipe=(rows,c)=>sweep(rows.map(([t,r,color])=>[...mix(bottom,top,t),r,r,color]),c,12);
    pipe([[0,74],[.045,126,gun],[.11,127],[.23,106],[.85,107],[.92,130,gun],
      [.98,99],[1,66]],iron);
    pipe([[.18,120],[.73,119]],p.alt);
    pipe([[.73,119],[.85,120]],p.shade);
    for(const t of [.14,.29,.82]) pipe([[t,125],[t+.048,125]],rubber);
    port(top,64,axis,p.alt);
    for(let i=0;i<4;i++){
      const dot=mix(bottom,top,.5+i*.058);
      const r=11+i*2;
      sweep([[...add(dot,X,105),r],[...add(dot,X,125),r*.85]],p.light,7);
    }
    const hose=[[200,1186,-311,35],[254,1171,-482,36],[273,1114,-572,33],
      [282,992,-601,30],[243,917,-552,30],[153,931,-365,32],[139,960,-126,36]];
    sweep(hose,iron,8);
    sweep(hose.map(a=>[...add(a,X,24),16]),p.alt,7);
  });
}

function ice() {
  sides(()=>{
    for(let i=0;i<4;i++) {
      const a=[140,1517-i*106,-133], b=[297+83*i,2023-i*190,-586-i*63];
      blade(a,b,117,81,p.main,[.7,.1,1],p.glow);
      blade(add(a,[58,-16,36]),add(b,[46,-144,77]),71,63,silver,[.7,0,1],p.alt);
    }
  });
  bind("Hips");
  const rows=[[0,927,-120,64],[0,866,-283,87],[0,784,-493,127],[0,782,-652,137],
    [0,879,-796,115],[0,1092,-893,82],[0,1255,-914,43],[0,1429,-916,1]];
  sweep(rows,p.main,8);
  sides(()=>{
    for(let i=1;i<6;i++) {
      const a=add(rows[i],X,rows[i][3]*.53), b=add(rows[i+1],[93,132,-114]);
      blade(a,b,79,53,i%2?silver:p.main,X,p.glow);
    }
  });
}

function stinger() {
  bind("Hips");
  const nodes=[[0,915,-80],[0,852,-337],[0,875,-587],[0,994,-783],
    [0,1214,-892],[0,1441,-918],[0,1683,-887],[0,1887,-772],
    [0,2039,-603],[0,2124,-421]];
  for(let i=1;i<nodes.length;i++) {
    const a=nodes[i-1], b=nodes[i], r=97-i*2.5;
    const shell=(rows,c)=>sweep(rows.map(([t,w,color])=>[...mix(a,b,t),r*w,r*w,color]),c,8);
    shell([[-.2,.67],[.3,.87,gun],[1.13,.63]],rubber);
    shell([[-.09,.61,p.shade],[.16,1.2],[.65,1.01],[.74,.86,p.light]],p.main);
    shell([[.79,.83],[.87,.81]],p.glow);
  }
  sweep([[0,2095,-499,81],[0,2150,-379,97],[0,2171,-263,76,76,p.light],
    [0,2163,-152,53],[0,2123,-47,33],[0,2049,61,2]],p.main,8);
  sides(()=>blade([91,2133,-394],[40,2142,-94],29,16,p.glow,X));
}

function basalt() {
  loft([[1101,0,-113,201,132],[1265,0,-182,304,217,iron],[1501,0,-231,354,250],
    [1730,0,-201,315,211,gun],[1906,0,-139,205,149]],rubber,9);
  sides(()=>{
    for(const [x,y,z,r] of [[153,1810,-264,162],[222,1622,-378,178],
      [300,1390,-295,157],[103,1332,-446,146]]) {
      const pt=(a,b,d)=>[x+(a+d)*r*.7,y+b*r,z+(a-d)*r*.7];
      const out=[.7,0,-.7];
      plate([pt(-.8,.57,0),pt(-.2,1,.18),pt(.65,.68,0),pt(1,-.18,0),
        pt(.24,-.98,0),pt(-.7,-.68,.15)],p.main,139,out,.19,pt(.15,.05,.54));
      plate([pt(-.68,.36,.32),pt(.02,.69,.45),pt(.54,.48,.4),pt(.67,-.34,.35),
        pt(-.17,-.7,.3),pt(-.58,-.31,.41)],iron,27,out);
      const crack=[pt(-.4,.61,.47),pt(-.23,.1,.6),pt(.09,-.12,.62),pt(.28,-.59,.47)];
      sweep(crack.map((a,i)=>[...a,i===3?3:9]),p.glow,5);
      blade(crack[2],pt(.62,.19,.47),16,9,p.glow,out);
    }
  });
}

function ghost() {
  bind("Hips");
  const rows=[[0,945,-104,77],[0,821,-193,84],[0,715,-358,98],
    [0,676,-576,111],[0,740,-781,112],[0,864,-857,104],[0,1031,-823,94],
    [0,1181,-711,89],[0,1314,-628,73],[0,1451,-615,66],[0,1552,-687,58],
    [0,1592,-813,45],[0,1558,-924,32],[0,1461,-994,2]];
  sweep(rows,p.main,10);
  for(const i of [2,3,4,5,6,8,9]) {
    const a=rows[i], b=rows[i+1];
    const segment=(t,d)=>[...mix(a,b,t),a[3]+d];
    sweep([segment(.08,4),segment(.42,4)],p.bounce,10);
    sweep([segment(.44,5),segment(.52,5)],p.alt,10);
  }
  sides(()=>{
    const fire=[[61,1030,-855,9],[81,1155,-954,35],[94,1342,-921,47],[77,1486,-816,35],
      [68,1573,-776,21],[64,1717,-722,1]];
    sweep(fire,p.alt,6);
    blade([67,1206,-927],[48,1492,-997],54,24,p.glow,X);
  });
}

function tails() {
  bind("Hips");
  // A central plume and four pairs, with different arcs in both elevations.
  function plume(tip) {
    const root=[tip[0]*.08,889,-93];
    const curve=(t,k)=>add(mix(root,tip,t),[tip[0]*k,k*310,-k*612]);
    const path=[root,curve(.19,.07),curve(.41,.16),curve(.57,.22),
      curve(.72,.23),curve(.81,.16),curve(.91,.06),tip];
    const radii=[42,58,87,121,112,93,59,2];
    const shape=path.map((pt,i)=>[...pt,radii[i]*.85,radii[i]]);
    sweep(shape.slice(0,6),p.main,9);
    sweep(shape.slice(5),silver,9);
    const dir=unit([.88,0,.46]);
    blade(add(path[2],X,68),add(path[5],X,78),40,23,p.shade,dir,p.glow);
    blade(add(path[5],X,53),add(path[4],X,105),42,17,silver,dir);
  }
  plume([0,2166,-557]);
  sides(()=>{
    for(const tip of [[383,2102,-789],[737,1814,-886],[859,1257,-899],[721,637,-827]]) plume(tip);
  });
}

export function back() {
  bind("Chest");
  [wings,whip,crystals,rockets,tanks,turbines,ice,stinger,whip,basalt,ghost,tails][p.id]();
}
