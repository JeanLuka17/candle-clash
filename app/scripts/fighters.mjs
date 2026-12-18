// Regenerate the transparent, right-facing arena sprites: node app/scripts/fighters.mjs
import { mkdirSync, writeFileSync } from "node:fs";

// Pearl, light, enamel, shade, reflected light, emitter, secondary emitter.
const colors = [
  ["Helion",    "fff1ff e4a6ff 9348fc 431593 2a256c 31fff4 f75aff"],
  ["Aurum",     "fffde3 ffe593 ffab17 a64904 543340 fff04a ff7716"],
  ["Etherion",  "f4ffff 9cfaff 3086ff 233bcc 351e80 57faff 9a8aff"],
  ["Blitz",     "fff9dd ffd462 ff771d c02811 72182a 4eefff ff392a"],
  ["Virox",     "fcffb0 d8ff27 67dc0e 00804a 084854 ff2897 c7ff16"],
  ["NEXUS",     "ffdada ff829d ee153d 92092c 411943 ff164c b998ff"],
  ["Frostfang", "ffffff ebffff 98e2ff 3670a1 2e4774 2bfaff 509bff"],
  ["Venom",     "fff3ff eda9ff ac39cb 581072 322052 e7ff38 ff428a"],
  ["Raijin",    "fffedb ffef68 ffb716 c25208 6c2b25 36dbff fff837"],
  ["Titan",     "f5f5ff bbb3ea 60558c 332753 211535 ff591c ffac30"],
  ["Nyx",       "f1fffe 81ffec 0cc5b1 126084 272865 53ffcb ba72ff"],
  ["Kitsu",     "fff2f5 ffb6c7 ff386a bb0e47 641653 ffcc42 ffffda"],
];

const ink = "#08091c", white = "#fff", night = "#161835";
const metal = "url(#metal)", steel = "url(#steel)", shell = "url(#shell)", foil = "url(#foil)";
let pearl, light, main, shade, bounce, neon, alt, id;
let out;

function gradient(name, stops, x = 0.28) {
  return `<linearGradient id="${name}" x2="${x}" y2="1">${stops.map((c, i) =>
    `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
}
function group(transform, draw) {
  out.push(`<g transform="${transform}">`); draw(); out.push("</g>");
}
function at(x, y, r, sx, draw, sy = sx) {
  group(`translate(${x} ${y}) rotate(${r}) scale(${sx} ${sy})`, draw);
}
function path(fill, d, stroke, width) {
  out.push(`<path fill="${fill}" d="M${d}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ""}/>`);
}
const plate = (fill, d, width = 2.8) => path(fill, d + "Z", ink, width);
const line = (fill, d, width = 1.5) => path("none", d, fill, width);
function disc(x, y, r, fill, w = 0) {
  out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${w ? ` stroke="${ink}" stroke-width="${w}"` : ""}/>`);
}
function pin(x, y, r, c = neon) {
  disc(x,y,r,metal,1.7); disc(x,y,r*.65,ink); disc(x,y,r*.34,c); disc(x-.4,y-.6,r*.15,white);
}
function spark(x, y, size, color = neon) {
  at(x,y,-18,size, () => {
    path(color,"-12 0-2-1 0-10 1-1 12 0 2 1 0 10-1 1Z");
    path(white,"-8 0-1-1 0-7 1-1 8 0 1 1 0 7-1 1Z");
  });
}
function eye(x,y,angle = 0,s = 1) {
  at(x,y,angle,s, () => {
    plate(ink,"-23-13 10-3 14 2 0 10-15 7");
    at(-1,-1,6,1.7,() => disc(0,0,18,"url(#glow)"),1);
    path(neon,"-19-8 11 0 0 7-12 4Z");
    path(white,"-14-5 9 0 0 4-9 2Z");
    path(neon,"-2-2 1-1 0 6Z");
    path(neon,"-33-8 2-1 27 0 2 1Z");
    spark(5,0,.85,white);
  });
}

// Hinged armor follows the bone from a to b. The width varies independently
// of the length so the boots can stay planted while the hips move.
function link([x,y],[u,v],width,draw) {
  const angle = Math.atan2(v-y,u-x)*180/Math.PI;
  at(x,y,+angle.toFixed(2),+(Math.hypot(u-x,v-y)/60).toFixed(3),draw,width);
}
function leg(hip,knee,ankle,near,size) {
  link(hip,knee,size*(id===4 ? 1.45 : 1.13), () => {
    plate(metal,"-12-8 9-22 31-20 56-12 66 0 56 16 27 20 0 18-13 9",3.5);
    plate(near ? shell : metal,"0-12 16-22 43-17 57-6 33 2 11 1",2);
    path(near ? light : main,"4-12 17-21 41-16 16-15Z");
    path(ink,"10 4 34 5 59-4 48 7 33 12 16 10Z");
    path(near ? neon : main,"17 5 36 6 49 2 38 10Z");
    path(bounce,"11 12 32 15 50 9 38 16 24 18Z");
    line(ink,"15-17 24-6 33-6M21-18 29-10",1.6);
    if (id===8) path(ink,"25-18 41-8 33-17M40-16 49-8 45-13Z");
  });
  link(knee,ankle,size*1.12, () => {
    plate(metal,"-4-13 23-17 48-11 57-15 68-9 66 13 49 14 30 12 13 20-5 16",3.6);
    plate(shell,"-2-12 15-22 27-16 57-13 47-3 18 5 6 1",2.5);
    path(light,"2-11 15-21 26-15 52-12 17-14Z");
    path(ink,"7-8 20-11 47-8 27-6 17 0Z");
    path(neon,"11-8 19-9 44-8 20-5Z");
    path(shade,"0 7 17 10 37 4 27 12 10 16Z");
    line(main,"30 9 49 4 55 9",2);
    path(steel,"44-1 49-4 58 2 52 3Z");
    if (id===1 || id===5 || id===9) {
      plate(metal,"3 12 15 3 31 3 49 14 28 21 12 21",2.3);
      path(main,"7 13 16 5 29 5 37 11 19 8Z");
      path(neon,"16 13 36 14 28 17Z");
    } else if (id===0 || id===2 || id===6 || id===11) {
      plate(foil,"14 7-18 34 9 26 23 12",2);
      path(neon,"-13 31 11 13 4 23Z");
    } else if(id===3) {
      plate(shell,"4 10 9 21 44 18 47 9 30 2 15 3",2);
      path(ink,"13 8 30 5 42 11 23 13Z");
      line(neon,"18 9 30 8 35 10",2);
    }
  });
  at(...knee,near ? -12 : -42,size*1.07, () => {
    plate(near ? shell : metal,"-19-10 3-17 17-9 14 7-5 18-17 12");
    path(main,"-17-9 2-15 13-10-6-5Z");
    path(light,"-16-9 3-16 9-13Z");
    path(ink,"-13-3 9-9 4 3-7 10Z");
    path(neon,"-10-2 2-6-5 4Z");
  });
  // The bottom of the sole lands at y=280, including stroke.
  at(ankle[0],279,0,size, () => {
    plate(metal,"-17-1-18-13-12-24 10-29 20-19 36-15 45-6 44-1",3);
    path(ink,"-16-5 0-7 11-3 43-5 43 0-16 0Z");
    path(shell,"-16-8-11-21 8-25 20-17 10-14 0-8Z");
    line(neon,"-16-5 1-6 11-3 35-4",1.8);
    if(id===4) {
      for (let i=0;i<3;i++) at(35-13*i,-5-i,0,1,() => {
        plate(shell,"-13 5-12-9 7-7 22 3 9 5",2);
        disc(20,1,5,alt,1.8);
      });
    } else if (id===1 || id===5 || id===9) {
      plate(shell,"10-4 17-18 37-16 46-7 46 .5 16 .5",2);
      path(light,"17-16 36-15 41-10 23-12Z");
      path(ink,"31 0 33-13 36 0Z");
      if (id===9) line(neon,"21-9 35-8 39-5",1.7);
    } else {
      for(let i=0;i<3;i++) at(32-i*10,-14+i,0,1, () => {
        plate(id===7 ? shell : steel,"-6 8 0-2 11 1 17 13 4 12",1.9);
        path(pearl,"-2 4 1-1 10 2 14 10 6 4Z");
      });
    }
  },1);
}

function core() {
  plate(metal,"99 140 161 145 174 171 153 196 126 190 102 179 91 164",4);
  plate(shell,"91 146 124 155 130 171 110 183 86 176",2.6);
  path(ink,"93 154 114 165 123 163 111 177 91 172Z");
  path(neon,"96 160 114 167 108 171Z");
  plate(metal,"98 95 121 68 168 66 188 90 192 116 169 145 163 165 143 181 111 166 107 139 88 116",4);
  for (let i=2;i>=0;i--) at(144-i*1.7,134+i*12,-7,1-i*.07, () => {
    plate(metal,"-32-10 6-4 31-11 23 5 7 16-26 5",2);
    path(i===2 ? main : bounce,"-30-8 7 2 28-9 19 3 7 9-22 1Z");
    path(i===2 ? neon : light,"-18-2 8 5 25-5 9 9Z");
  });
  plate(shell,"115 71 158 78 178 72 197 94 192 118 159 145 122 129 105 90",3.5);
  path(shade,"119 88 159 120 192 99 191 117 159 141 120 122Z");
  path(ink,"118 88 151 97 181 87 192 98 183 115 159 137 124 119Z");
  path(metal,"115 86 147 91 161 102 184 89 187 103 160 121 132 110Z");
  path(light,"115 84 146 90 161 102 142 94Z");
  path(neon,"130 102 160 115 185 99 160 130Z");
  path(white,"146 112 160 118 177 106 160 124Z");
  if (id===5 || id===9) {
    pin(159,117,18); disc(159,117,25,"url(#glow)");
    spark(159,117,1.4,white);
  } else if (id===3 || id===8 || id===6 || id===11) {
    plate(steel,"119 74 169 73 188 85 161 113 155 103 149 106 125 91",2.3);
    path(pearl,"132 82 178 85 162 102 157 94 151 97Z");
    if (id===3 || id===11) pin(164,103,9,alt);
  } else if(id===4) {
    plate(metal,"140 113 175 109 161 140");
    path(alt,"146 116 171 113 161 134Z");
    path(ink,"153 119 166 118 161 127Z");
  } else if (id===7) {
    plate(foil,"140 95 157 106 172 92 166 118 158 123 144 115");
    path(ink,"144 101 157 110 168 99 161 115 156 120Z");
  }
}

function shoulder() {
  if (id===9 || id===1 || id===5) {
    plate(metal,"-39 7-34-18-11-34 16-30 33-15 36 8 14 27-24 26",4);
    plate(shell,"-37 5-32-17-11-33 16-29 32-11 15-12-7 0-22 0",2);
    path(light,"-33-12-31-17-10-32 15-28-8-26Z");
    path(ink,"-18-12-10-23 12-22 20-15-2-18Z");
    path(neon,"-15-14-9-21 6-21Z");
    line(main,"-34 13-15 8-1 8 14-3 31-1",3);
    pin(12,6,12);
    for(let i=0;i<3;i++) line(alt,`${-24+6*i} 15l3 6`,2.5);
  } else if (id===4) {
    disc(0,0,25,shell,3.5);
    path(metal,"-23 0Q-7-17 17-13L24 1 13 20-12 20Z");
    path(light,"-20-10Q-13-26 10-21L-9-16Z");
    pin(3,2,15,alt);
    disc(-12,-12,3,ink); disc(-6,-16,2,ink);
  } else if (id===8 || id===3) {
    plate(shell,"-32 11-27-12-12-24 10-24 26-11 29 5 15 19-10 16",3.3);
    path(light,"-29 4-25-11-12-22 8-22 15-16-6-18Z");
    path(ink,"-29 9-7-10 14-14 24-3 13 11-9 6Z");
    path(neon,"-18 3-6-7 8-9-1-1Z");
    if(id===8) path(ink,"-21-13-11-22-12-6ZM-7-23 5-23-5-10Z");
    else path(alt,"-26 11-10 8 18 13 9 17Z");
    pin(11,2,10);
  } else {
    for (let i=0;i<2;i++) at(0,13-i*13,i*13-9,1, () => {
      plate(i ? shell : metal,"-39 14-27-12-8-26 14-23 27-11 29 7 10 19-13 10",3);
      path(i ? light : main,"-35 10-26-12-8-25 13-22-9-17Z");
      path(ink,"-31 10-11-9 10-14 23-5 2 7-13 4Z");
      path(i ? neon : alt,"-26 7-11-6 4-9-6 0Z");
      path(shade,"-2 7 24-4 25 6 10 16Z");
    });
    if ([0,2,6,11].includes(id)) {
      plate(foil,"-8-20-52-35-28-8-16-4",2.4);
      path(pearl,"-48-32-11-20-26-19Z");
    }
    pin(9,-3,11);
  }
}

function fist() {
  plate(metal,"-18-14-6-21 15-20 23-12 24 12 17 19-7 19-20 9",3.3);
  plate(shell,"-18-12-6-21 12-18 15 3 2 9-14 4",2);
  path(light,"-16-12-6-19 10-17-5-15Z");
  path(ink,"-13-8 7-13 10-6-5 1Z");
  path(neon,"-9-7 7-10 0-5Z");
  for(let i=0;i<4;i++) at(16+(i===1?2:0),-14+i*8,0,1, () => {
    plate(i<2 ? shell : metal,"-5-4 5-5 10 0 8 5-3 4",1.7);
    path(i<2 ? pearl : light,"-4-3 5-4 8-1 1-1Z");
  });
  plate(metal,"-13 5 0 2 10 8 6 16-8 15",2);
  line(main,"-9 7 0 5 6 9",2);
}
function claw() {
  plate(metal,"-19-14 4-19 20-12 18 9 5 16-18 12",3);
  path(shell,"-18-11 1-17 15-11 3 6-13 4Z");
  for(let i=0;i<4;i++) at(9-i*1.8,-14+i*8,i===3 ? 55 : -24+i*15,1, () => {
    plate(metal,"-4-5 12-6 22-1 24 4 9 4-2 6",2.2);
    path(main,"0-4 11-5 19-1 7-1Z");
    if(id===4) disc(22,1,5,alt,1.8);
    else {
      plate(steel,"12-3Q28-3 30 15L18 5 12 4",1.7);
      path(pearl,"14-2Q25 0 28 10L21 3Z");
    }
  });
  line(neon,"-11-6 0-8-5-2",2);
}
function pincer() {
  plate(shell,"-24-9-11-24 9-32 34-26 52-6 29-13 17-9 9 3-7 14-22 8");
  path(light,"-19-12-10-23 8-31 33-25 43-14 25-22 4-25Z");
  path(ink,"-6-10 8-22 27-19 11-14 4-4Z");
  path(neon,"2-11 10-20 24-18 12-17Z");
  plate(metal,"-13 4 13 3 18 11 29 10 46 0 33 18 7 26-11 18");
  path(main,"-4 13 14 16 36 10 30 17 6 23Z");
  line(neon,"13 6 18 14 28 13",2);
  pin(-5,0,11);
}
function arm(start, elbow, end, s, hand, rotation, near) {
  link(start,elbow,s, () => {
    plate(metal,"-9-10 8-19 31-17 49-10 61-13 69-2 58 13 29 16 7 12-7 9",3.5);
    path(shade,"3-14 24-15 42-10 31 3 14 10Z");
    line(main,"13 11 30 10 43 4",2.5);
    line(ink,"32 15 41-10M39 13 47-10",3.5);
    path(neon,"34 11 42-5 40 7Z");
  });
  if(near) at(...start,0,s,shoulder);
  else pin(...start,20,alt);
  disc(...elbow,15*s,metal,3);
  link(elbow,end,s*(id===9 ? 1.35 : 1), () => {
    plate(metal,"-9-10 12-21 35-20 51-15 57-18 63-13 64 13 48 16 25 22 0 15-12 8",3);
    plate(shell,"-13-17 10-24 34-20 52-12 48 3 26 13 6 10",2.5);
    path(light,"-10-16 10-23 34-19 48-13 23-17 3-12Z");
    path(ink,"-6-13 16-11 28-6 47-9 30 4 15 4Z");
    path(neon,"3-10 16-7 27-3 41-6 29 0 17 0Z");
    path(white,"13-7 29-2 21-2Z");
    line(main,"5 13 25 17 46 10",2.1);
    line(ink,"37-15 41-12 35 5M43-13 46-11 40 4",1.6);
    if (id===8) path(ink,"9-21 21-9 18-21M24-20 31-8 30-19Z");
    if (near && [0,2,5,6,7,11].includes(id)) {
      plate(foil,"32-16-35-31-7-9 13-8",2);
      path(neon,"-30-29 11-16-6-17Z");
    }
  });
  pin(...elbow,9*s,alt);
  at(...end,rotation,s*(id===9 ? 1.27 : 1),hand);
}

// Heads share a neck socket (155, 82); each face is drawn in side elevation.
function phoenix() {
  plate(shell,"150 75 104 42 129 44 91 15 155 35 134 12 177 32 191 52");
  path(light,"103 21 150 39 171 58 130 36ZM143 19 171 32 178 44Z");
  path(neon,"99 19 145 43 124 36ZM110 45 134 50 151 66Z");
  plate(metal,"122 79 142 42 175 37 198 51 207 68 186 86 157 99 133 91 113 99");
  plate(shell,"174 74 155 94 153 83 117 92 128 78 100 76 144 57");
  path(light,"112 75 143 62 162 71 141 68Z");
  path(neon,"123 88 140 74 165 72 143 79Z");
  plate(shell,"117 35 158 42 178 34 195 47 201 60 151 55");
  path(pearl,"124 38 161 45 177 36 186 44 175 41 162 49Z");
  path(ink,"179 43 191 50 191 58Z");
  eye(181,62,3);
  plate(steel,"170 77 195 58Q238 71 207 98Q212 85 193 84L182 91",3.3);
  path(white,"176 76 196 60Q218 66 216 82L206 73 192 69Z");
  path(ink,"179 76 190 70 194 70 188 76ZM175 78 204 82 190 85Z");
  path(neon,"158 91 171 79 181 88 170 85Z");
  pin(144,57,8);
}
function bull() {
  plate(foil,"175 52Q226 59 222 11Q247 62 191 73");
  path(pearl,"224 22Q234 51 209 57Q226 47 224 22Z");
  plate(metal,"119 71 138 41 166 29 187 33 207 51 206 66 227 80 224 96 194 102 171 92 147 100");
  plate(shell,"140 47 160 30 185 32 205 50 198 65 184 50 161 54");
  path(light,"149 42 161 31 185 34 193 42 172 37Z");
  path(ink,"163 38 190 43 196 54 179 45Z");
  plate(shell,"148 55 105 57 123 76 148 72");
  path(ink,"114 60 140 62 130 69Z");
  plate(metal,"143 57 168 47 193 62 208 86 177 96 153 84");
  path(main,"152 58 177 67 184 78 166 71Z");
  eye(186,62,-3,.93);
  path(foil,"165 46 185 49 198 61 176 54Z");
  plate(shell,"177 80 197 65 218 72 232 83 226 96 198 99 179 93");
  path(light,"180 81 198 67 217 73 223 78 199 74Z");
  path(ink,"183 87 199 76 222 80 229 87 217 92 205 87 195 89 201 94 218 96 195 96Z");
  path(main,"206 79 217 81 211 85Z");
  disc(218,94,10,"none",7);
  out.push('<circle cx="218" cy="94" r="10" fill="none" stroke="url(#foil)" stroke-width="4"/>');
  spark(225,101,.7);
  plate(foil,"153 49Q115 56 107 12Q89 71 154 75L164 60",3.5);
  path(pearl,"106 23Q115 53 149 52L145 59Q116 58 106 23Z");
  path(shade,"104 36Q114 65 145 62L146 71Q111 70 104 36Z");
  line(ink,"130 48 127 68M137 50 135 71",3);
  pin(151,61,11,main);
}
function dragon() {
  plate(foil,"147 57 114 12 163 38 161 14 189 41 194 61");
  path(pearl,"120 17 160 40 154 45ZM164 21 184 41 172 39Z");
  plate(metal,"120 74 148 39 183 35 199 47 205 62 241 70 234 96 198 104 168 95 136 98");
  plate(shell,"161 76 112 100 124 83 96 84 137 57 97 47 166 40 181 57");
  path(light,"103 49 151 44 133 54ZM104 82 138 60 135 69ZM118 95 142 74 148 81Z");
  plate(shell,"148 49 172 40 189 21 191 46 205 62 180 58");
  path(pearl,"157 49 175 41 187 28 181 46Z");
  eye(185,60,-9,1.04);
  plate(shell,"159 80 184 70 203 58 226 63 237 55 245 69 242 81 220 83 186 77");
  path(light,"161 80 204 61 226 65 235 59 229 69 207 66Z");
  path(ink,"197 74 217 68 227 73 214 72ZM234 69 241 71 240 78 233 76Z");
  plate(shell,"170 82 201 94 235 91 246 85 236 99 195 106 182 115 182 101 160 94");
  path(neon,"178 88 200 96 235 93 225 97 199 100Z");
  path(pearl,"184 78 196 80 193 89ZM201 80 208 82 205 90ZM215 82 221 83 218 89ZM228 83 238 82 232 94ZM196 92 201 85 204 94ZM211 93 214 87 219 92ZM222 92 226 87 228 92Z");
  plate(foil,"152 62 104 27 145 36 171 52",2.3);
  path(white,"110 31 143 38 164 51 138 42Z");
  pin(151,67,11);
}
function canine() {
  const fox=id===11, wolf=id===6;
  const cream=id===3 ? "#fff0cf" : "#f5fbff";
  plate(shell,fox ? "160 48 190 9 189 55" : "158 44 182 17 189 57");
  path(ink,"169 44 181 25 181 48Z");
  plate(shell,"123 71 138 39 166 32 192 42 202 60 231 68 235 79 213 100 188 100 164 90 134 103 139 92 112 93 127 79 109 76");
  path(light,"140 43 166 34 191 43 166 40 149 55ZM114 76 140 58 146 67Z");
  path(shade,"116 91 147 69 184 58 174 83 141 96 149 87Z");
  if (wolf) {
    plate(foil,"167 74 139 101 144 85 93 101 123 74 99 66 151 58");
    path(white,"101 96 131 74 150 70 126 86Z");
  }
  plate(fox ? steel : shell,fox ? "133 62 111 7 147 24 166 51" : wolf ? "136 59 123 9 155 30 163 52" : "132 60 121 16 150 29 166 50");
  path(ink,fox ? "136 55 118 15 145 31 157 53Z" : "136 53 127 23 148 35 157 51Z");
  path(fox ? main : light,"139 51 133 33 144 41 144 37 153 50Z");
  plate(cream,"143 71 166 74 187 68 201 62 224 66 234 74 229 84 210 99 185 98 168 85 130 94 144 82 126 82",2.4);
  path(wolf ? "#81abdb" : "#cf8993","135 91 155 78 188 85 219 83 195 95 212 95 186 96 169 82Z");
  path(ink,"166 78 192 83 227 79 211 92 190 93Z");
  path(shade,"182 84 206 88 219 84 209 91 191 91Z");
  path(white,"182 82 190 84 187 88ZM201 84 205 84 202 88ZM211 83 221 81 214 91Z");
  plate(metal,"214 71 224 65 237 68 236 76 228 82 219 79",2);
  path(white,"219 71 224 67 232 69Z");
  if (fox) {
    path(cream,"142 56 157 42 180 39 195 46 203 65 179 75 153 70Z");
    path(main,"146 44 179 53 198 62 179 69 162 62 139 62 159 56Z");
    path(ink,"127 72 156 67 179 74 154 73Z");
    path(main,"178 42 188 44 195 55Z");
  } else {
    path(ink,"150 47 182 53 197 63 182 72 165 68Z");
    path(light,"151 42 179 47 195 58 174 51Z");
    pin(145,62,10);
  }
  eye(183,61,0,fox ? .86 : .95);
  if (wolf) path(shade,"151 36 170 42 166 48ZM156 76 146 85 164 78Z");
}
function frog() {
  plate(metal,"124 89Q122 41 158 46Q181 22 203 47L231 67 235 85 215 103 169 108Z");
  path(main,"131 74Q126 44 165 50Q189 32 204 51L231 70 217 83Z");
  plate(ink,"140 76C138 24 191 20 198 67L178 79");
  disc(169,59,18,neon);
  disc(169,59,31,"url(#glow)");
  path("#ffb4df","153 60Q156 77 180 68L167 66Z");
  path(white,"162 52 171 45 182 51 179 65 169 69Z");
  path(ink,"165 44 176 48 175 71 166 58Z");
  spark(160,57,.83,white);
  plate(shell,"135 69Q126 37 153 30Q183 22 201 66L175 52 154 46");
  path(pearl,"138 53Q145 18 179 41L154 37Z");
  plate(shell,"136 82 180 74 199 57 229 67 238 78 220 84 181 85 151 79");
  path(alt,"151 80 182 76 200 60 220 66 202 65 191 76 225 78 190 82Z");
  path(ink,"214 70 224 70 219 75Z");
  for (const [x,y,r] of [[155,39,2],[161,40,1],[160,35,1.3],[201,71,2],[207,73,1],[203,67,1]]) disc(x,y,r,ink);
  plate(ink,"147 80Q186 91 234 79L214 102 171 104");
  path(neon,"172 97Q188 87 213 97L190 102Z");
  path(pearl,"151 82 164 84 166 97ZM169 85 176 86 173 92ZM181 86 188 86 184 91ZM194 86 202 85 198 91ZM207 85 214 84 209 90ZM218 84 230 82 218 96Z");
  plate(shell,"145 83 173 99 207 99 233 85 221 103 182 112 158 102");
  line(alt,"161 96 179 104 209 101",2.4);
  pin(138,78,13,alt);
  path(alt,"219 85Q216 96 221 105Q226 113 220 114Q215 113 217 105L215 85Z");
}
function robot() {
  plate(metal,"126 69 116 26 144 43 140 12 166 37 177 8 186 43 210 23 204 57 209 70 194 91 165 99 143 86",3.7);
  path(steel,"120 33 138 49 133 58ZM143 20 159 40 150 45ZM176 15 182 43 171 55ZM207 31 201 54 195 47Z");
  plate(shell,"133 55 158 36 174 46 190 36 206 53 184 61 156 58");
  path(ink,"163 41 177 19 184 43 174 59Z");
  path(neon,"173 43 177 33 179 44 175 51Z");
  plate(metal,"143 65 172 71 205 63 202 83 188 98 162 91");
  plate(shell,"169 80 187 65 202 70 204 85 187 98 175 92");
  path(ink,"173 82 186 71 189 91 184 94ZM193 71 200 75 200 84 193 90Z");
  line(alt,"180 83 184 77 185 88M196 77 197 84",1.6);
  at(180,60,-4,2,()=>disc(0,0,22,"url(#glow)"),1);
  path(neon,"134 52 170 58 211 52 207 63 174 68 149 63Z");
  path(white,"133 55 172 60 229 54 203 60 173 64Z");
  spark(194,59,1.3,white);
  pin(141,61,11);
  line(main,"147 73 158 84 167 85M151 70 156 76",2.4);
}
function scorpion() {
  plate(metal,"124 78 119 50 139 63 139 36 154 49 179 40 204 52 212 73 193 95 162 99");
  plate(shell,"130 71 145 50 177 38 204 47 220 32 207 64 185 72 164 63");
  path(light,"135 66 146 51 177 40 203 49 171 46Z");
  path(ink,"165 54 191 52 208 46 196 58Z");
  plate(shell,"144 71 172 79 204 70 213 84 204 99 191 92 164 98");
  path(ink,"170 86 183 80 197 78 191 92 179 95Z");
  disc(192,68,24,"url(#glow)");
  for (let i=0;i<3;i++) disc(176+i*12,66+i*2,3+i,neon,1);
  spark(201,68,.8,white);
  plate(foil,"193 82Q216 82 218 110L202 98 189 92");
  plate(shell,"168 81Q194 76 201 110L186 98 168 96");
  path(light,"173 84 188 87 195 100 184 92Z");
  pin(151,71,10,alt);
}
function tiger() {
  disc(181,40,14,shell,3);
  plate(shell,"113 78 130 52 153 34 184 37 202 50 204 65 224 74 218 94 193 101 166 93 134 105 138 90 104 96 119 82");
  path(light,"148 44 161 35 182 39 195 48 170 43ZM112 92 140 66 137 80Z");
  disc(137,45,17,shell,3);disc(137,45,11,ink);
  path(pearl,"128 43 139 40 145 51 137 48Z");
  path(ink,"139 61 158 57 176 71ZM149 45 165 36 156 52ZM169 36 189 40 175 49ZM117 80 145 65 136 77ZM117 91 156 73 146 87Z");
  plate(steel,"143 82 175 69 200 64 224 75 219 89 211 101 186 101 166 90 149 99 153 87 131 91",2);
  path(ink,"148 83 167 77 184 85 173 84ZM173 84 193 88 222 82 210 97 192 96Z");
  path(white,"181 87 189 89 186 94ZM198 89 207 88 202 103Z");
  plate(metal,"206 73 222 72 226 77 219 85 208 81",2);
  path(light,"209 74 220 73 218 77Z");
  path(ink,"185 49 203 51 202 62 196 56Z");
  eye(184,62,-6);
  line(ink,"190 75 193 75M195 79 198 79",2.2);
  path(neon,"173 46 163 55 168 55 160 67 176 53 171 53Z");
}
function gorilla() {
  plate(metal,"112 72 126 51 155 37 178 39 196 52 204 67 225 78 222 105 193 115 159 100 125 95");
  path(shell,"121 65 132 51 156 39 178 41 193 53 166 48Z");
  path(ink,"141 54 170 42 147 60ZM120 76 135 55 131 81Z");
  plate(shell,"149 62 156 51 187 52 204 62 200 70 180 66");
  path(light,"153 59 160 52 185 54 195 60 173 56Z");
  eye(187,70,-3,.87);
  plate(metal,"162 81 185 80 200 72 222 76 222 85 232 91 225 108 202 114 179 105");
  path(shell,"180 85 197 85 214 88 229 92 218 96 192 93Z");
  path(ink,"190 83 202 74 220 77 219 85 207 88ZM183 91 204 97 226 96 218 104 197 103Z");
  path(main,"196 81 203 77 209 83ZM214 78 219 80 215 84Z");
  path(pearl,"191 94 199 96 201 102ZM211 98 221 98 215 102Z");
  line(neon,"149 72 158 88 176 93 183 104",2);
  pin(146,70,12);
}
function cobra() {
  plate(metal,"129 110Q71 55 105 32Q140 8 181 43L190 68 161 103Z");
  plate(shell,"130 104Q84 53 109 37Q136 18 174 41L149 59 151 85");
  path(ink,"131 94 109 72 107 45 131 34 159 41 126 53 125 69Z");
  path(alt,"129 87 112 67 111 48 133 39 144 42 118 52Z");
  line(pearl,"135 28 111 37 100 49",2);
  plate(shell,"133 71 138 46 162 34 199 36 231 55 239 69 227 79 183 76 159 91");
  path(light,"140 48 164 36 197 38 223 53 191 45 165 43Z");
  path(ink,"146 50 158 44 176 50 164 54ZM219 63 229 59 232 65Z");
  path(shade,"147 72 176 58 227 72 189 70 157 85Z");
  eye(198,57,-5,1.13);
  plate(ink,"165 78 231 76 208 94 176 91");
  plate(steel,"157 81Q196 100 225 87L219 95 191 101 167 97");
  path(pearl,"212 76Q209 87 216 94Q218 82 225 76ZM193 76 202 76 198 84Z");
  path(alt,"197 87Q242 80 254 72L272 72 255 76 267 81 251 78Q231 88 197 87Z");
  pin(152,65,9,alt);
}

// Back silhouettes. The tails wrap behind the pelvis and blades fan out
// from the shoulder rather than projecting beyond the play space.
function wings() {
  for (const [x,y] of [[10,225],[9,193],[18,166],[16,135],[8,94],[16,48],[43,12],[76,22]]) {
    const start = y>160 ? [115,168] : [112,110];
    link(start,[x,y],1, () => {
      plate(shell,"0-12 31-17 60 0 35 9 40 4 14 13-3 9",2.3);
      path(shade,"0 1 31-6 59 0 24 6Z");
      path(light,"9-10 31-16 58 0 30-10Z");
      path(neon,"11-3 30-7 58 0 32-2Z");
      path(pearl,"28-6 57 0 37-3Z");
    });
  }
  spark(44,37,.77);
}
function whip() {
  const d="121 165C65 211 9 197 27 144S17 81 29 63";
  line(ink,d,17); line(main,d,11); line(light,d,3);
  if(id===1) {
    plate(foil,"26 84 14 55 47 26 38 65");
    path(ink,"26 77 24 57 41 35 31 60Z");
    line(neon,"26 57 40 38",2);
  } else {
    line(ink,"20 77 34 82M22 93 35 91M23 110 38 109M21 126 35 131M16 148 31 153M17 172 32 167M30 189 40 176M50 196 55 182M73 195 71 180",6);
    path(alt,"45 22 12 67 27 66 12 102 50 53 34 56Z");
    path(white,"39 33 20 62 32 62 20 88 44 56 30 59Z");
    path(neon,"107 87 64 65 72 56 38 32 52 53 46 57 61 70 51 70Z");
    path(neon,"75 108 44 116 59 125 9 156 42 129 31 116Z");
  }
}
function crystals() {
  plate(metal,"64 94 38 154 53 85 28 108 79 22 126 95 110 148");
  path(shade,"50 105 79 33 101 96 78 70Z");
  for(const [x,y] of [[9,111],[11,65],[32,17],[78,9],[98,39]]) {
    link([110,106],[x,y],1, () => {
      plate(shell,"0-10 31-17 60 0 26 14 2 11",2.4);
      path(alt,"2 6 22 2 58 0 26 12Z");
      path(light,"3-4 31-16 58 0 29-6Z");
      path(white,"7-4 32-13 55-2 31-8Z");
      path(neon,"2 1 25-4 51-1 31-1Z");
    });
  }
  plate(shell,"133 181Q42 247 17 189L21 155 36 187 60 192 109 158");
  path(neon,"22 164 31 191 59 199 31 195Z");
  path(ink,"55 192 48 209 51 193ZM36 188 25 198 32 185Z");
  spark(57,49,1);
}
function rockets() {
  for(const [x,y,r] of [[83,109,50],[73,130,27]]) {
    at(x,y,r,1, () => {
      path("#ff3216","-2-14Q-29-27-46-2L-42-17-67 8-54 6-60 26Q-36 9-34 18L-26 14-29 25 0 15Z");
      path("#ffbe16","0-12Q-27-20-56 9L-32 1-42 12-14 6-19 17 1 12Z");
      path(white,"0-10-38 2-15 2-19 9 0 6Z");
      plate(metal,"-9-18 12-15 53-10 57 11 6 15-9 18");
      plate(shell,"5-20 54-20 75 0 52 20 5 20");
      path(alt,"9 7 54 7 69 0 53 17 9 17Z");
      path(pearl,"10-17 52-16 58-10 10-12Z");
      path(ink,"18-5 38-6 43 0 38 6 18 6Z");
      line(neon,"21 0 36 0M-5-14-5 14",3);
    });
  }
  plate(shell,"132 171C42 248 5 185 36 164Q62 148 72 180L54 178Q74 200 112 154");
  path(pearl,"33 170Q59 151 69 178L53 175 56 183 41 176 43 181 33 179Z");
  path(shade,"27 180Q42 209 81 199Q48 218 31 196Z");
}
function tanks() {
  for(const [x,y,r] of [[94,63,-9],[57,95,17]]) {
    at(x,y,r,1, () => {
      plate(metal,"-17-26-9-33 10-33 19-22 19 40-18 40");
      plate(foil,"-14-20 15-20 15 28-14 28",2);
      path(alt,"-12-2Q-4-12 12-4V27H-12Z");
      path(white,"-11-18-6-18-8 24-11 22Z");
      disc(0,-9,4,pearl);disc(8,-14,2,pearl);
      line(ink,"-18 14 15 14M-18 23 15 23",6);
    });
  }
  line(ink,"66 110Q-5 114 28 178L88 188",14);
  line(alt,"66 110Q-5 114 28 178L88 188",7);
  line(white,"66 108Q-2 114 30 177",1.7);
}
function turbines() {
  for(const [x,y] of [[15,152],[19,78],[51,19],[100,12]]) {
    link([124,115],[x,y],1, () => {
      plate(metal,"-2-14 27-22 60 0 32 11 10 16");
      path(shell,"1-9 28-19 56-1 29-10Z");
      path(neon,"5-4 27-6 56 0 27 0Z");
      path(alt,"13 9 39 2 32 7Z");
    });
  }
}
function ice() {
  plate(shell,"116 166Q60 187 46 125L35 136 9 82 12 141 21 136 16 172 27 167 38 193 46 183 62 207 113 196");
  path(white,"13 98 32 148 40 137 43 164 56 160 65 188 32 159 30 166 23 139 16 143Z");
  path(shade,"21 128 30 150 46 164 42 151 70 180 42 175Z");
  for(let i=0;i<4;i++) at(114-i*5,82+i*13,-10-i*12,1, () => {
    plate(foil,"10-7-64-66-32-10-6 17");
    path(white,"-3-3-61-61-39-27Z");
    path(neon,"-54-51-30-10-20-5Z");
  });
}
function stinger() {
  const nodes=[[118,164],[67,174],[35,155],[26,124],[29,90],[42,61],[66,36],[95,27],[125,26]];
  for (let i=1;i<nodes.length;i++) link(nodes[i-1],nodes[i],1, () => {
    plate(metal,"-7-8 12-15 52-14 69-4 63 11 35 15 3 11");
    plate(shell,"-9-16 16-21 49-16 40-2 17 4",2);
    path(light,"-5-15 15-19 43-16 15-14Z");
    line(neon,"49-11 42 1 49 9",3.5);
  });
  plate(shell,"107 13Q154-4 180 42L141 31 133 40 109 29");
  path(neon,"118 15Q151 11 175 38L142 23 124 27Z");
  path(pearl,"129 16 146 17 156 23Z");
}
function basalt() {
  plate(metal,"50 129 50 74 82 38 121 24 160 42 176 108 105 159");
  for(const [x,y,r] of [[107,52,20],[75,69,-3],[50,99,-30]]) at(x,y,r,1, () => {
    plate(shell,"-24 15-20-18-5-28 19-19 27 7 7 26");
    path(light,"-19-16-5-26 17-18-6-21Z");
    path(ink,"-19-13-3-17 2-8 15-5 25 6 4 18-19 10Z");
    line(neon,"-18-15-6-9-4 0 7 12M-3 0 9 2",2.6);
  });
}
function ghost() {
  plate(shell,"130 163C66 251-12 191 35 135S24 70 14 105C19 39 106 67 69 126S79 181 113 143");
  path(ink,"23 77Q51 47 75 89Q57 69 39 79L50 73ZM26 146 50 151 46 169 22 163ZM24 172 48 176 58 192 38 197Z");
  path(main,"35 150 46 154 38 161 30 158ZM30 177 46 180 44 189 36 187Z");
  path(alt,"24 167 44 172 33 174ZM41 199 58 194 52 201Z");
  line(alt,"22 82Q53 44 76 93T56 157",2);
  path(neon,"10 124C51 59 100 97 62 144C95 84 30 103 10 124Z");
  path(alt,"66 152Q19 121 48 58L33 72 72 16Q24 46 24 88L13 79Q9 137 66 152Z");
  path(pearl,"46 136Q15 106 34 67L28 91 22 86Z");
}
function tails() {
  for(const [x,y] of [[101,9],[65,11],[31,26],[16,56],[10,97],[11,137],[9,177],[14,217],[34,244]]) {
    link([130,162],[x,y],1, () => {
      plate(shell,"-3 4C14 4 22-25 39-18Q52-12 60 0C46-5 46 15 31 14Q19 7-3 4",2.1);
      path(pearl,"43-14Q52-10 59-1C49-3 46 10 38 11L43 2 39 5 44-5Z");
      path(ink,"32-18 38-9 36 5 40-8 36-18Z");
      path(neon,"11 3 29-12 35-6 27-5Z");
      path(light,"17 6 32 2 37-3 32 9Z");
    });
  }
}

// Pose sheet: lean and crouch are applied above the hips. Knees, soles and
// both guards have independent targets in arena space.
const poses = [
  // face, back, torso transform, rear knee, front knee, heels, elbow / guard / angle / hand, size
  [phoenix, wings,    [0,0,0,1],      [99,211], [201,197], [53,209], [69,155,131,145,-12,fist], [207,153,247,115,-24,claw], .96],
  [bull, whip,        [0,8,4,1.13],   [86,210], [202,209], [48,209], [54,152,108,189,26,fist], [215,168,255,122,-52,fist], 1.2],
  [dragon, crystals,  [0,0,-3,1],     [97,203], [205,193], [55,208], [64,153,119,170,17,claw], [213,155,248,124,-17,claw], 1],
  [canine, rockets,   [-4,11,10,1],   [91,213], [202,205], [42,210], [79,167,139,140,-33,fist], [214,168,266,139,-16,fist], 1],
  [frog, tanks,       [0,23,6,1],     [72,207], [210,201], [48,198], [66,163,119,183,22,claw], [214,175,248,143,-11,claw], 1.01],
  [robot, turbines,   [-2,0,-4,1.06], [92,202], [196,197], [53,207], [59,151,75,211,65,fist], [206,141,248,93,-47,fist], 1.09],
  [canine, ice,       [-7,5,8,1],     [91,206], [207,201], [45,214], [61,158,119,145,-24,claw], [218,154,249,117,-17,claw], 1],
  [scorpion, stinger, [4,12,3,1],     [83,210], [206,203], [43,209], [73,166,127,170,7,pincer], [210,173,246,129,-36,pincer], .98],
  [tiger, whip,       [-2,6,5,1.06],  [86,208], [202,198], [45,209], [62,168,120,144,-28,fist], [212,151,246,109,-31,claw], 1.08],
  [gorilla, basalt,   [-4,15,5,1.19], [91,220], [183,214], [59,190], [43,149,110,183,20,fist], [224,156,241,217,68,fist], 1.3],
  [cobra, ghost,      [1,0,-6,.93],   [106,211],[192,191], [65,202], [87,156,137,134,-25,claw], [204,140,249,108,-33,claw], .88],
  [canine, tails,     [6,0,1,.95],    [96,211], [204,195], [52,208], [81,155,137,170,8,claw], [215,147,256,105,-42,fist], .93],
];

function drawFighter([face,back,[dx,dy,angle,width],rear,front,heels,low,high,size]) {
  const pose=`translate(${140+dx} ${165+dy}) rotate(${angle}) scale(${width} 1) translate(-140 -165)`;
  const joint = (x,y) => {
    const c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180);
    return [Math.round(140+dx+(x-140)*width*c-(y-165)*s), Math.round(165+dy+(x-140)*width*s+(y-165)*c)];
  };
  const guard = (start,[x,y,u,v,a,hand],near) => arm(start,[x,y],[u,v],size,hand,a,near);
  // A shared 300-unit rig. The stage can move the joints independently via
  // <use>, while portraits still get the complete figure without a fragment.
  const part = (name,draw) => {
    out.push(`<g id="${name}">`); draw(); out.push("</g>");
  };
  part("back",back);
  part("lead-leg",() => leg(joint(151,172),front,[heels[1],258],false,size));
  part("lead-arm",() => guard(joint(174,101),high,false));
  part("rear-leg",() => leg(joint(124,172),rear,[heels[0],258],true,size));
  part("torso",() => group(pose,core));
  part("head",() => group(`translate(${dx+Math.round(angle*1.25)} ${dy})`,face));
  const socket = joint(106,104);
  const hand = id===8 ? claw : low[5];
  const reach = hand===pincer ? 51 : hand===claw ? 41 : id===9 ? 35 : 28;
  part("punch",() => guard(socket,[180,119,Math.round(295-size*reach),112,-4,hand],true));
  part("parry",() => guard(socket,[178,158,215,100,-68,low[5]],true));
  part("ready",() => guard(socket,low,true));
  out.push("</defs>");
  for(const name of ["back","lead-leg","lead-arm","rear-leg","torso","head"]) {
    out.push(`<use href="#${name}"/>`);
  }
  out.push('<use id="strike" href="#punch"/><use id="guard" href="#parry"/><use id="rest" href="#ready"/>');
}

const dir=new URL("../public/fighters/",import.meta.url);
mkdirSync(dir,{recursive:true});
for (id=0;id<poses.length;id++) {
  const [name,palette]=colors[id];
  [pearl,light,main,shade,bounce,neon,alt]=palette.split(" ").map(c=>`#${c}`);
  out=[
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="300" height="300" stroke-linejoin="round">`,
    `<title>${name}</title>`,
    `<style>#strike,#guard{display:none}#strike:target,#guard:target{display:inline}:target~#rest{display:none}</style>`,
    "<defs>",
    gradient("shell",[light,main,shade,bounce]),
    gradient("metal",["#656688","#343653",night,ink,bounce]),
    gradient("steel",[white,"#dfeaff","#8592bd","#47466b"]),
    gradient("foil",[pearl,light,main,shade,main],.65),
    `<radialGradient id="glow"><stop stop-color="${neon}" stop-opacity=".89"/><stop offset="1" stop-color="${neon}" stop-opacity="0"/></radialGradient>`,
  ];
  drawFighter(poses[id]);
  out.push("</svg>");
  writeFileSync(new URL(`${id}.svg`,dir),out.join("\n")+"\n");
}
