import { memo, useId, type ReactNode } from "react";
import "../styles/stage-scenery.css";

type SceneProps = { id: string };
const sides = ["", "translate(1200 0) scale(-1 1)"];

// Panoramas span the whole field. Landmarks scale with its height and crop
// horizontally, keeping circular features round even on a narrow stage.
function Panorama({ children }: { children: ReactNode }) {
  return <svg width="100%" height="100%" viewBox="0 0 1200 300" preserveAspectRatio="none">{children}</svg>;
}

function Landmark({ children }: { children: ReactNode }) {
  return <svg width="100%" height="100%" viewBox="-1100 0 2200 300" preserveAspectRatio="xMidYMid slice">{children}</svg>;
}

function Gradient({ id, colors }: { id: string; colors: string[] }) {
  return <linearGradient id={id} x2="0" y2="1">
    {colors.map((color, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />)}
  </linearGradient>;
}

function NeonDistrict({ id }: SceneProps) {
  return <>
    <defs>
      <Gradient id={id + "sun"} colors={["#fff3a2", "#ff8279", "#fc329e", "#9724ff"]} />
      <pattern id={id + "windows"} width="34" height="25" patternUnits="userSpaceOnUse">
        <path d="M1 2h9m4 0h4m4 0h9M5 10h4m4 0h4m4 0h6M1 18h4m8 0h16" stroke="#5bdcff" strokeWidth="2" opacity=".56" />
        <path d="M1 10h3m18-8h9M7 18h3" stroke="#ff76da" strokeWidth="2" />
      </pattern>
      <pattern id={id + "scan"} width="1" height="5" patternUnits="userSpaceOnUse">
        <path d="M0 0h1" stroke="#ceffff" strokeWidth="2" />
      </pattern>
      <g id={id + "tower"}>
        <path d="M0 245V19L17 9h24V0h18v9h12v236" fill="#101330" />
        <path d="M17 11h50v216H17z" fill={`url(#${id}windows)`} />
        <path d="M17 9v219H0V19zm7 38h45v17H24zm8 34h24v145H32z" fill="#090d26" opacity=".82" />
        <path d="M15 117V10h56M64 87v119M45 0v-22m5 22v-12" stroke="currentColor" fill="none" strokeWidth="2" />
        <path d="M17 42h54m-54 4h54M0 165h71" stroke="currentColor" opacity=".55" strokeWidth="3" />
        <circle cx="45" cy="-22" r="2" fill="#ff4188" />
      </g>
    </defs>
    <Landmark>
      <circle cy="103" r="201" fill={`url(#${id}flare)`} />
      <circle cy="103" r="76" fill={`url(#${id}sun)`} />
      <path d="M-76 91H76m-152 7H76m-152 8H76m-152 10H76m-151 12H75m-145 13H70m-132 15H62m-116 15H54"
        stroke="#702075" strokeWidth="3" />
      <path d="M-80 128H80m-150 13H70m-136 15H66m-129 15H63" stroke="#792473" strokeWidth="6" />
      <path d="M-320 62l297 5-124 3zm400 16 245-10-132 10zm-141 3-144 5 85-1z" fill="#ff89cb" opacity=".46" />
    </Landmark>
    <Panorama>
      {Array.from({ length: 34 }, (_, i) => {
        const y = 82 + (i * 73) % 62 + (1 - Math.abs(17 - i) / 17) * 54;
        return <g key={i} transform={`translate(${i * 36 - 9} ${y})`}>
          <path fill={i % 2 ? "#482664" : "#342654"} d="M0 166V7h6V0h9v-16h1V0h16v9h12v157z" />
          <path fill={`url(#${id}windows)`} opacity=".47" d="M4 9h24v111H4z" />
        </g>;
      })}
      <path d="M0 211Q560 150 1200 191" stroke="#171637" strokeWidth="11" fill="none" />
      <path d="M0 207Q560 146 1200 187" stroke="#ff6cb8" strokeWidth="2" fill="none" />
      {[[20, 51], [112, 102], [243, 68], [341, 126], [463, 160], [649, 160], [754, 99], [869, 52], [976, 91], [1109, 27]].map(([x, y], i) =>
        <use key={x} href={`#${id}tower`} x={x} y={y} color={i % 2 ? "#ff4bbf" : "#55dafa"} />)}
      {sides.map((side, i) => <g key={side} transform={side} color={i ? "#ff55d9" : "#57ffff"}>
        <path d="M0 0h50v24h17v148h24v-44h32v115H0zM137 240V130h63v-21h14v21h11v116z" fill="#080c27" />
        <path d="M0 20h43v110H0zm150 122h62v29h-62z" fill={`url(#${id}windows)`} />
        <path d="M0 12Q183 152 348 52M0 18Q180 155 348 52M63 26Q199 94 246 41" fill="none" stroke="#090e2b" strokeWidth="2" />
        <ellipse cx="140" cy="82" rx="104" ry="100" fill={`url(#${id}${i ? "flare" : "glow"})`} />
        <path d="M99 72l29 105h22l31-105z" fill="currentColor" opacity=".18" />
        <path d="M99 72l29 105h22l31-105z" fill={`url(#${id}scan)`} opacity=".35" />
        <g className="scenery-hover" stroke="currentColor" strokeWidth="2">
          <path d="M140 24l34 47-34 42-34-42z" fill="currentColor" fillOpacity=".25" />
          <path d="M140 24v89m-34-42 34 13 34-13-34-10z" fill="none" />
          <ellipse cx="140" cy="71" rx="54" ry="13" transform="rotate(-20 140 71)" fill="none" />
        </g>
        <path d="M105 180h67M0 135h49v65m123 0h120" stroke="currentColor" strokeWidth="4" fill="none" />
      </g>)}
      <path d="M0 215h128l22-12h214v17h96v-23h46v13h62v12h108v-18h82v12h145v-18h144v-9h153v61H0z" fill="#090d26" />
      <path d="M0 221h438m60 4h211m48-2h443" stroke={`url(#${id}rim)`} strokeDasharray="30 5 3 5" strokeWidth="2" />
    </Panorama>
  </>;
}

function SolarForge({ id }: SceneProps) {
  return <>
    <defs>
      <Gradient id={id + "lava"} colors={["#fff9b2", "#ffae28", "#ff3212", "#ffad23"]} />
      <pattern id={id + "chain"} width="14" height="29" patternUnits="userSpaceOnUse">
        <rect x="2" y="2" width="10" height="18" rx="5" stroke="#190f1c" strokeWidth="4" fill="none" />
        <path d="M7 14v17M7 0v5" stroke="#190f1c" strokeWidth="5" />
      </pattern>
    </defs>
    <Panorama>
      <path d="M0 0v72l129 26 23-8 144 20-35-18 120-10-178-15-63-32L0 26zm1200 0v94l-176-9-153 20 31-17-115 1 149-32 39-26z" fill="#381627" opacity=".62" />
      <path d="M0 137l110-57 68 71 48-19 70 35 84-61 58 29 38-8 95 66 211-96 23 32 91-29 52 33 116-68 136 72v88H0z" fill="#782433" />
      <ellipse cx="597" cy="131" rx="373" ry="189" fill={`url(#${id}glow)`} />
    </Panorama>
    <Landmark>
      <path d="M-53 90Q-94 61-70 47Q-138 17-111-16H92Q164 20 64 44Q98 62 38 98z" fill="#59182c" opacity=".7" />
      <path d="M-26 96Q-95 41-49 43Q-61 7-123 5Q-26-10-9 49Q6 24 0-8Q48 21 27 60Q80 23 116 35Q53 51 42 95" fill="#d13322" />
      <circle cy="87" r="116" fill={`url(#${id}glow)`} className="scenery-pulse" />
      <path d="M-31 95Q-55 53-85 42Q-32 57-22 79L-34 34-7 76Q5 35-7 16Q21 45 14 77L36 40 24 79Q57 43 83 61Q60 58 29 94" fill={`url(#${id}lava)`} />
      <path d="M-320 221l120-46 33-6 69-39 29-11 28-34 39 8 37-9 43 33 23 3 39 29 67 20 108 57z" fill="#421528" />
      <path d="M-200 175l110-42 48-44-78 93 76-43-41 57 84-101 64 94-27-66 155 70-82-23-45-13 15 42-129 26z" fill="#281223" />
      <path d="M-47 92l14-8 30 6 38-8 28 19-25-9 27 31 35 14-27-5 47 34-66-38-19-24-18-5 8 22-16-18-14-4-20 23-24 9-11 19-64 31 56-35 10-20 28-10 8-20-30 19z" fill={`url(#${id}lava)`} />
      <path d="M-16 99l-18 35-30 20 9 9-58 40 80-40-14-10 24-16zM9 124l25 26-4 15 44 34-33-39 1-14z" fill="#ff5c1a" />
    </Landmark>
    <Panorama>
      <path d="M0 185l159 11 113-21 140 25 104-12 55 13 175-10 149-18 305 7v66H0" fill="#761f21" />
      <path d="M0 195l413 10 78-7 85 9 181-3 122-15 321 15v37H0z" fill={`url(#${id}lava)`} />
      <path d="M0 202l380 11 149-5-106 11 213-5 78 1 197-15 289-7v43H0zm580 26 189-11 95 2-81 2z" fill="#c42d19" />
      {sides.map((side, i) => <g key={side} transform={side}>
        <path d="M0 0h97l-15 73 26 15 17 39 61-13 41 14 72-7 47 49 113 46-95 20H0" fill="#301123" />
        <path d="M108 88l68 31 56 1 15 10 55-8 43 44-49-33-51 6-68-10z" fill="#ff6124" />
        <path d="M179 123l55 5 10 88-65-8zM261 129l15 2 11 83-17-1z" fill={`url(#${id}lava)`} />
        <path d="M186 125l6 75 6-45 6 41 5-69m15 2 9 83" fill="#ff4c17" stroke="#ff5c15" strokeWidth="2" />
        <ellipse cx="224" cy="195" rx="155" ry="80" fill={`url(#${id}glow)`} className="scenery-pulse" />
        <g transform={`translate(${i ? 139 : 96} -20) rotate(${i ? 10 : -8})`}>
          <rect width="14" height="191" fill={`url(#${id}chain)`} />
        </g>
        <path d="M0 40l37 14 9 76 44 11 3 30 68-6 8 38 103-8 23 14 30-6 31 15 84 12v22H0z" fill="#160e1d" />
        <path d="M0 121l46 9 44 11-31 4m32 26 70-6-33 10m41 28 103-8-81 13m134-5 31 15 84 12" fill="#a53623" stroke="#ee592b" />
        <path d="M17 132l31 20-5 15 24 16-18-20 4-13zm123 51 10 20-23 8 12 18-4-14 24-10z" fill="#ff4522" />
      </g>)}
    </Panorama>
  </>;
}

function CrystalPalace({ id }: SceneProps) {
  return <>
    <defs>
      <Gradient id={id + "ice"} colors={["#efffff", "#7ceaff", "#6478e5", "#202453"]} />
      <linearGradient id={id + "aurora"} x2="0" y2="1">
        <stop stopColor="#51ffcc" stopOpacity="0" />
        <stop offset="1" stopColor="#5dfbe1" stopOpacity=".58" />
      </linearGradient>
      <g id={id + "shard"}>
        <path d="M0 0l23 40v127l-23 25-21-33V44z" fill={`url(#${id}ice)`} />
        <path d="M0 0l-5 61-16-17zM-5 61l28-21-23 152z" fill="#efffff" opacity=".55" />
        <path d="M0 0l23 40-28 21zM-21 44l16 17 5 131-21-33z" fill="#3044b3" opacity=".55" />
        <path d="M0 0l-21 44 16 17 28-21M-5 61l5 131" stroke="#bcffff" fill="none" />
      </g>
      <g id={id + "spire"}>
        <path d="M-17 211V80l-5-6L0 0l22 74-5 6v131" fill={`url(#${id}ice)`} />
        <path d="M0 0l4 72-26 2zm4 72 13 8v131H3z" fill="#3844a4" />
        <path d="M-12 191v-78l6-22 6 22v78m7 0v-83l4-12 3 14v81" fill="#263981" />
        <path d="M-6 108v56M11 111v48M0 0v-10m-21 85h42" stroke="#c1ffff" strokeWidth="2" />
      </g>
    </defs>
    <Panorama>
      <path d="M0 0h1200v23Q994 8 865 72T477 63T0 118z" fill={`url(#${id}aurora)`} />
      <path d="M0 0h1200v85Q1030 5 790 90T467 46T0 92z" fill={`url(#${id}aurora)`} opacity=".64" />
      <path d="M0 139l104-66 88 45 123-54 84 65 87 21 124 32 142-64 50 3 99-63 117 49 87-60 95 56v132H0z" fill="#4966b6" />
      <path d="M0 139l104-66-18 36 40-14 66 23-97-4-24 8 10-16zm192-21 123-54 84 65-78-44-13 22-2-26zM802 121l99-63 117 49-95-27-32 25 7-30zm216-14 87-60-11 32 18-7 88 31-88-11-28 5 11-26z" fill="#a7eaff" />
      <path d="M0 193l137-38 87 7 49-38 163 52 229 46 196-67 72 8 104-42 163 37v87H0z" fill="#243e8b" />
    </Panorama>
    <Landmark>
      <circle cy="100" r="181" fill={`url(#${id}glow)`} />
      <circle cy="101" r="77" fill="#aafcff" opacity=".44" />
      <circle cy="101" r="87" fill="none" stroke="#acffff" strokeDasharray="1 5" />
      {[-1, 1].map(s => <g key={s} transform={`scale(${s} 1)`}>
        <use href={`#${id}spire`} transform="translate(115 91) scale(.67)" />
        <use href={`#${id}spire`} transform="translate(47 49) scale(.81)" />
        <use href={`#${id}spire`} transform="translate(74 75) scale(.79)" />
        <use href={`#${id}spire`} transform="translate(24 86) scale(.66)" />
      </g>)}
      <use href={`#${id}spire`} y="17" />
      <path d="M-134 174h68l65-48 64 48h71v61h-268z" fill="#283881" stroke="#95ecff" strokeWidth="3" />
      <path d="M-98 222v-44m22 0v44m21 0v-48l55-41 55 41v48m21 0v-44m22 0v44" stroke="#6f9de7" strokeWidth="5" fill="none" />
      <path d="M-27 227v-40q0-21 27-37 27 16 27 37v40" fill={`url(#${id}ice)`} />
      <ellipse cy="224" rx="262" ry="62" fill={`url(#${id}glow)`} />
    </Landmark>
    <Panorama>
      {sides.map((side, i) => <g key={side} transform={side}>
        <path d="M0 229h495l-49-13-85-5-69-20-96 10-62-35L0 146z" fill="#18285e" />
        {[[32, -12, -7, 1.6], [107, 64, 13, 1], [196, 102, -21, .83], [218, 135, 16, .61], [289, 167, 33, .45]].map(([x, y, r, scale]) =>
          <use key={x} href={`#${id}shard`} transform={`translate(${x} ${y + i * 16}) rotate(${r}) scale(${scale})`} />)}
        <path d="M0 0h253l-97 12-26 42-8-37-38 9-9 64-22-55L0 57zm0 193 43 22 49-11 86 17 24-4 138 19H0z" fill="#121f56" />
        <path d="M0 55l52-24 23 59 9-64 38-9 8 37 26-42 97-12M0 193l43 22 49-11 86 17 24-4 138 19" fill="none" stroke="#82cdef" strokeWidth="3" />
      </g>)}
    </Panorama>
  </>;
}

function ToxicJungle({ id }: SceneProps) {
  return <>
    <defs>
      <Gradient id={id + "cap"} colors={["#672392", "#e33dd6", "#ff9ee8"]} />
      <Gradient id={id + "leaf"} colors={["#6cff9f", "#027669", "#032331"]} />
      <g id={id + "mushroom"}>
        <ellipse rx="91" ry="59" fill={`url(#${id}flare)`} />
        <path d="M-7-3Q-20 30 1 73h21Q-5 32 7-3" fill="#482871" stroke="#ff77da" strokeWidth="2" />
        <path d="M-53 1Q-2-66 53 1Q38 18-53 1" fill={`url(#${id}cap)`} />
        <ellipse cy="2" rx="53" ry="7" fill="#8c247c" stroke="#ffe0fc" strokeWidth="2" />
        <path d="M-51 2Q-5 3-4-3Q1 4 46 2M-34-10l8-7m8-5 5-2m17 3 2 4m15-2 10 8" stroke="#ffc4f3" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
      <g id={id + "plant"}>
        {[-71, -36, 4, 43, 70].map(r => <g key={r} transform={`rotate(${r})`}>
          <path d="M0 0Q-32-38 12-85Q30-39 0 0" fill={`url(#${id}leaf)`} />
          <path d="M0 0Q-4-52 12-85M-1-33l-7-14m9 4 11-13" fill="none" stroke="#052b35" strokeWidth="2" />
        </g>)}
      </g>
    </defs>
    <Panorama>
      <ellipse cx="644" cy="81" rx="321" ry="212" fill={`url(#${id}glow)`} />
      <path d="M0 145Q328 111 402 0h147q-126 52-94 189h-43Q393 36 0 242M682 0q84 95-4 211h153Q724 71 1040 0H872Q755 103 729 0" fill="#0a4142" opacity=".65" />
      <path d="M0 148q253 38 380-22l67 14 90-7 53 5 69-11 84 8 145-36 312 9v130H0z" fill="#07514f" />
      <path d="M469 138q6 36-17 86h43l-4-85zm55-4-19 97h116l-13-98zm98 0 9 92h18l-9-96zm41-6 10 95h39l-20-89z" fill="#55d7b3" opacity=".54" />
      <path d="M535 133l-10 84m18-75-3 64m17-70-4 50m27-44 12 78m40-80 5 67m36-78 16 78" stroke="#7cfddd" strokeWidth="3" opacity=".42" />
      <path d="M466 0l-67 209 75-39L511 0zm104 0-74 218 40-20L603 0zm83 0-99 224 110-25L720 0z" fill="#caff84" opacity=".13" />
      <ellipse cx="584" cy="222" rx="282" ry="44" fill={`url(#${id}glow)`} />
      {sides.map((side, i) => <g key={side} transform={side}>
        <path d="M0 0h344q-117 93-34 182l87 45H0z" fill="#072c37" />
        <path d="M0 0h147q-86 114 204 23L487 0h69Q396 52 292 67Q151 99 264 202l115 38H0z" fill="#061924" />
        <path d="M243 78Q148 106 301 216Q201 181 178 113T43 81Q113 125 83 190Q148 151 205 217L0 171V85Q36 49 0 0h40q49 72 203 78" fill="#093239" />
        <path d="M401 31Q377 124 321 52M441 2Q417 134 354 44M300 53Q294 152 265 88T187 108M120 0Q251 134 371 0" fill="none" stroke="#05242b" strokeWidth="4" />
        {[142, 241, 340, 412, 483].map((x, j) => <g key={x} transform={`translate(${x} ${52 + ((j + i) * 67) % 73})`}>
          <path d="M0 0q-13-61 9-141M0 0q12-15 13-34Q-7-18 0 0" stroke="#041c26" strokeWidth="3" fill="#09805e" />
          <ellipse rx="23" ry="31" fill={`url(#${id}glow)`} />
          <path d="M0-6q-10 15 0 20Q8 9 0-6" fill="#c1ff74" />
        </g>)}
        <path d="M0 163q66 56 145 33t154 5q49-32 82 14 64-14 93 22H0z" fill="#061725" />
        <use href={`#${id}plant`} transform="translate(252 226) rotate(33) scale(1.2)" />
        <use href={`#${id}plant`} transform="translate(375 234) rotate(12) scale(.56)" />
        <use href={`#${id}mushroom`} transform={`translate(117 ${i ? 137 : 115}) rotate(-12) scale(1.44)`} />
        <use href={`#${id}mushroom`} transform="translate(211 184) rotate(15) scale(.77)" />
        <use href={`#${id}mushroom`} transform="translate(328 209) rotate(7) scale(.43)" />
        <use href={`#${id}plant`} transform="translate(66 252) rotate(15) scale(1.21)" />
        <use href={`#${id}plant`} transform="translate(190 250) scale(.56)" />
        <use href={`#${id}plant`} transform="translate(213 -12) rotate(148) scale(1.4)" />
        <use href={`#${id}plant`} transform="translate(401 -21) rotate(178) scale(.85)" />
      </g>)}
    </Panorama>
  </>;
}

function VoidDimension({ id }: SceneProps) {
  return <>
    <defs>
      <linearGradient id={id + "orbit"}>
        <stop stopColor="#4422bb" stopOpacity=".1" />
        <stop offset=".33" stopColor="#746aff" />
        <stop offset=".5" stopColor="#fff8fc" />
        <stop offset=".67" stopColor="#ff80cc" />
        <stop offset="1" stopColor="#ef22ff" stopOpacity=".05" />
      </linearGradient>
      <pattern id={id + "stars"} width="163" height="93" patternUnits="userSpaceOnUse">
        <path d="M3 8h1m24 9h1m13 37h1m87-33h1m20 52h1m-70 6h1m-57-4h1m65-60h1m51 21h1" stroke="#dedbff" />
        <path d="M70 24l1 6 5 1-5 1-1 6-1-6-5-1 5-1z" fill="#d5c3ff" />
      </pattern>
      <g id={id + "rock"}>
        <path d="M-33-5l14-15 37-5 18 16-13 33-21 16-18-10z" fill="#100d2c" />
        <path d="M-33-5l14-15 37-5 18 16-32 6z" fill="#6441b1" />
        <path d="M36-9L23 24 2 40 4-3z" fill="#281951" />
        <path d="M-33-5L4-3 36-9" stroke="#bc85ff" fill="none" strokeWidth="2" />
      </g>
    </defs>
    <Panorama>
      <ellipse cx="322" cy="188" rx="399" ry="129" fill={`url(#${id}glow)`} transform="rotate(-15 322 188)" />
      <ellipse cx="837" cy="63" rx="356" ry="108" fill={`url(#${id}flare)`} transform="rotate(-15 837 63)" />
      <path d="M0 252Q634 148 1100 0H900Q617 123 0 202" fill="#7235b4" opacity=".35" />
      <rect width="1200" height="252" fill={`url(#${id}stars)`} />
    </Panorama>
    <Landmark>
      <g transform="translate(0 119) rotate(-13)">
        <circle r="154" fill={`url(#${id}flare)`} className="scenery-pulse" />
        <g stroke={`url(#${id}orbit)`} fill="none">
          <circle r="88" strokeWidth="2" strokeDasharray="142 75 110 18" />
          <circle r="75" strokeWidth="6" />
          <ellipse rx="289" ry="36" strokeWidth="2" />
          <ellipse rx="210" ry="29" strokeWidth="8" />
          <ellipse rx="239" ry="23" strokeWidth="4" />
        </g>
        <circle r="67" fill="#09031b" stroke="#f5beff" strokeWidth="3" />
        <circle r="64" fill="#050315" stroke="#651fa1" strokeWidth="4" />
        <path d="M-304 0Q0 8 304 0Q0 60-304 0" fill={`url(#${id}orbit)`} />
        <path d="M-234 0Q0 47 234 0" fill="none" stroke="#fff2ff" strokeWidth="2" />
      </g>
    </Landmark>
    <Panorama>
      {sides.map((side, i) => <g key={side} transform={side}>
        <g transform={i ? "translate(20 -30) rotate(7 186 151)" : undefined}>
          <path d="M0 0h162l-38 47 98 28-32 11 114 52-86-20 86 85-164-105 30-9-91-29z" fill="#442679" />
          <path d="M0 0h141l-34 53 91 26-26 14 108 43-74-19 94 91-170-109 20-10-90-24z" fill="#08061d" />
          <path d="M144 0l-35 52 91 27-26 14 130 48-93-23 90 85-107-88-30-21 14-13-87-26zM214 119l32 53-17-9 42 75-56-84 16 7z" fill={i ? "#ff60eb" : "#a38eff"} />
          <path d="M342 0l-60 44 24 2-74 47 86-51-22-1 73-41z" fill="#bc73ff" />
        </g>
        <g className="scenery-hover">
          <use href={`#${id}rock`} transform="translate(87 149) rotate(20) scale(1.4)" />
          <use href={`#${id}rock`} transform="translate(194 173) rotate(-34) scale(.48)" />
          <use href={`#${id}rock`} transform="translate(350 57) rotate(37) scale(.49)" />
          <use href={`#${id}rock`} transform="translate(421 79) rotate(-65) scale(.25)" />
          <use href={`#${id}rock`} transform="translate(394 202) rotate(10) scale(.72)" />
        </g>
        <path d="M0 184l70 38 72-30 17 30 86-17 12 23 52-9 74 23H0z" fill="#120d31" stroke="#6c40ab" strokeWidth="2" />
      </g>)}
    </Panorama>
  </>;
}

function NexusCore({ id }: SceneProps) {
  return <>
    <defs>
      <pattern id={id + "cells"} width="36" height="20" patternUnits="userSpaceOnUse">
        <path d="M0 10h12l6-10h12l6 10-6 10H18l-6-10" stroke="#66f8ff" fill="none" opacity=".25" />
      </pattern>
      <linearGradient id={id + "metal"}>
        <stop stopColor="#0a1832" />
        <stop offset=".52" stopColor="#315277" />
        <stop offset=".57" stopColor="#112240" />
        <stop offset="1" stopColor="#060e21" />
      </linearGradient>
    </defs>
    <Panorama>
      <rect width="1200" height="243" fill={`url(#${id}cells)`} />
      <ellipse cx="600" cy="114" rx="461" ry="116" fill={`url(#${id}glow)`} />
      <path d="M0 0h1200L877 62H323zM0 249l319-83h562l319 83z" fill="#0b1934" />
      <path d="M0 0l373 56h454L1200 0M0 243l383-61h434l383 61" stroke="#436784" strokeWidth="4" fill="none" />
      {sides.map(side => <g key={side} transform={side}>
        <path d="M0 27h317l97 48h190M0 206h322l92-44h190" fill="none" stroke="#061027" strokeWidth="26" />
        <path d="M0 27h317l97 48h190M0 206h322l92-44h190" fill="none" stroke="#30f3ff" strokeWidth="3" />
        <path d="M0 93h358l25 22h221M0 139h357l22-14h225" fill="none" stroke="#4eb7ed" strokeDasharray="26 4 6 4" strokeWidth="3" />
        {[0, 165, 306].map((x, i) => <g key={x} transform={`translate(${x} 0) scale(${1 - i * .2} 1)`}>
          <path d="M0 0h121v40L93 72v98l36 35v41H0z" fill={`url(#${id}metal)`} stroke="#466487" strokeWidth="3" />
          <path d="M0 42h50l19 26v101l-24 26H0z" fill="#071228" />
          <path d="M87 0v34L53 72v93l35 40v38" stroke="#38d5f8" strokeWidth="5" fill="none" />
          <path d="M19 72v91" stroke="#ff9f51" strokeWidth="11" strokeDasharray="5 6" />
          <path d="M64 0v31H0m0 177h64v30" stroke="#365278" strokeWidth="4" fill="none" />
        </g>)}
        <path d="M346 0l129 36 15 32v106l-20 22-145 43h116l68-44V39L461 0" fill="#081329" stroke="#315475" strokeWidth="3" />
        <path d="M188 0l113 48h48m0 141h-44l-157 54" fill="none" stroke="#67dfed" strokeWidth="3" />
      </g>)}
    </Panorama>
    <Landmark>
      <g transform="translate(0 118)">
        <circle r="123" fill="#060f24" stroke="#497094" strokeWidth="5" />
        <circle r="111" fill="none" stroke="#1d3a54" strokeWidth="18" strokeDasharray="31 4" />
        <circle r="111" fill="none" stroke="#ffb75e" strokeWidth="4" strokeDasharray="21 14" />
        <circle r="92" fill="#0a2844" stroke="#45769b" strokeWidth="9" />
        <g className="scenery-rotor" fill="none">
          <circle r="91" stroke="#75fdff" strokeWidth="4" strokeDasharray="78 12 4 20.35" />
          <circle r="76" stroke="#060e23" strokeWidth="18" strokeDasharray="11 8.1" />
          <circle r="59" stroke="#62edff" strokeWidth="7" strokeDasharray="44 17.8" />
        </g>
        <circle r="48" fill="#081e40" stroke="#88dcff" strokeWidth="2" />
        <circle r="122" fill={`url(#${id}glow)`} className="scenery-pulse" />
        <path d="M0-38l33 19v38L0 38l-33-19v-38z" fill="#23cadc" stroke="#bcffff" strokeWidth="3" />
        <path d="M0 0l33-19v38L0 38z" fill="#1773b5" />
        <path d="M0 0l-33-19L0-38l33 19z" fill="#cdffff" />
        <path d="M-232 0l232-3 232 3L0 3z" fill="#dbffff" opacity=".58" />
      </g>
    </Landmark>
  </>;
}

const stages = [
  { Scene: NeonDistrict, sky: ["#100f34", "#83227f", "#ff7997"], light: "#2ef8ff", accent: "#ff37be" },
  { Scene: SolarForge, sky: ["#270f25", "#d34425", "#ffc247"], light: "#ffab27", accent: "#ff371d" },
  { Scene: CrystalPalace, sky: ["#151954", "#4184cf", "#cbffff"], light: "#88ffff", accent: "#a198ff" },
  { Scene: ToxicJungle, sky: ["#062038", "#147c68", "#98fb9c"], light: "#8fff76", accent: "#f954ea" },
  { Scene: VoidDimension, sky: ["#080620", "#251454", "#5a24a3"], light: "#7961ff", accent: "#fd59e9" },
  { Scene: NexusCore, sky: ["#061221", "#13466c", "#051224"], light: "#49faff", accent: "#ffae52" },
];

function Platform({ id, arena }: SceneProps & { arena: number }) {
  const { light, accent } = stages[arena];
  const metal = arena === 0 || arena === 5;
  return <Panorama>
    <defs>
      <Gradient id={id + "deck"} colors={["#11142b", "#050818", "#172039"]} />
      <linearGradient id={id + "rim"} gradientUnits="userSpaceOnUse" x2="1200">
        <stop stopColor={light} />
        <stop offset=".5" stopColor={arena === 5 ? light : accent} />
        <stop offset="1" stopColor={arena === 0 ? accent : light} />
      </linearGradient>
      <pattern id={id + "plate"} width={metal ? 200 : 311} height="50" y="252" patternUnits="userSpaceOnUse">
        {metal ? <>
          <path d="M1 9h198l-16 19h-61l-13 13H77L66 28H17z" fill="#202841" stroke="#424962" />
          <path d="M18 14h164l-7 7H25zM79 28h40l-8 8H86z" fill="#060b20" />
          <path d="M35 17h130" stroke={light} strokeWidth="3" strokeDasharray={arena === 5 ? "11 3" : "54 6"} />
          <path d="M0 33h53m94 0h53" stroke={accent} strokeWidth="2" />
        </> : arena === 2 ? <>
          <path d="M0 0h311v8l-25 7-25 24-5-25-43 3-21 31-14-36-45 18-27-17-32 7-15 20-19-26L0 8z" fill={`url(#${id}ice)`} opacity=".72" />
          <path d="M8 0l51 40 7-31 8 11 32-7 27 17 8-26 51 44 3-37 18 6 43-3 5 25 9-35z" fill="#24389c" opacity=".64" />
          <path d="M40 14l26-5 8 11m67-16 37 8 14 36 3-37 18 6m43-3 14-10 16 11" stroke="#a5faff" fill="none" />
        </> : arena === 3 ? <>
          <path d="M0 0h311v14q-36-6-69 1t-81 0q-48 36-99 4Q48 32 0 14z" fill="#10524e" />
          <path d="M0 5q77 24 155 2t156-2M43 9q61 80 147-1M127 8q136 69 155-3" stroke="#287760" strokeWidth="4" fill="none" />
          <path d="M42 10q-25 12-17 34Q42 32 42 10m70 2q0 26 16 24 0-17-16-24m107 3q-14 12-12 22 17-2 12-22" fill={light} opacity=".7" />
        </> : arena === 4 ? <>
          <path d="M0 0h311v7l-54 12-37-10-68 31-35-25-34 8-31-9L0 7z" fill="#372370" />
          <path d="M0 17l48 7 39 14 19-8 27 13m47-3 42-21 22 7 67-9" stroke="#b55cff" strokeWidth="2" fill="none" />
          <path d="M52 14l43-8-12 17zm65 1 41-10-6 35zm103-6 37 10 8-12zM21 31l28 7-7 7zm244 5 16-7 14 6-23 8z" fill="#9162de" />
        </> : <>
          <path d="M0 0h311v14L257 9l-50 23-51-11-38 23-16-29-35 16L0 14z" fill={light} opacity=".28" />
          <path d="M0 13L61 5l6 26 35-16 16 29 5-33 84 21-22-22 72-1 54 4" fill={accent} opacity=".27" />
          <path d="M12 0l54 14 22-5 30 35-31-28-22 4zm214 0-35 14 23 3-8 15 15-18-16-2z" fill={accent} />
          <path d="M12 0l54 14 22-5 30 35M226 0l-35 14 23 3-8 15" stroke={light} fill="none" />
        </>}
      </pattern>
    </defs>
    <path d="M0 231h1200v69H0z" fill={`url(#${id}deck)`} />
    <path d="M0 231h1200v21H0z" fill={`url(#${id}rim)`} opacity=".24" />
    <path d="M0 231h1200M0 239h1200M0 246h1200M0 260h1200" stroke={`url(#${id}rim)`} opacity=".52" />
    <path d="M0 253h1200v47H0z" fill={`url(#${id}plate)`} />
    <path d="M0 251l105-20m45 20 87-20m63 20 58-20m92 20 27-20m123 20v-20m150 20-27-20m177 20-58-20m208 20-87-20m237 20-105-20" stroke="#090b18" strokeWidth="3" opacity=".66" />
    <path d="M0 252h1200" stroke={`url(#${id}rim)`} strokeWidth="10" opacity=".22" />
    <path d="M0 252h1200" stroke={`url(#${id}rim)`} strokeWidth="4" />
    <path d="M0 251h1200" stroke="#fff" opacity=".72" />
  </Panorama>;
}

// Two tiled layers, each animated as a single path group rather than per particle.
function Particles({ id, arena }: SceneProps & { arena: number }) {
  const rain = arena === 0;
  const mark = ["l-5 17", "l2-3", "h.1", "h.1", "l2 2", "v-6"][arena];
  return <Panorama>
    {[0, 1].map(layer => {
      const path = Array.from({ length: rain ? 83 : 44 }, (_, i) =>
        `M${(i * 127 + layer * 33) % 1200} ${(i * i * 41 + i * 37 + layer * 61) % 253}${mark}`).join("");
      return <g key={layer} className="scenery-drift" stroke={rain || arena === 2 ? "#c3faff" : stages[arena].light}
        strokeLinecap="round" strokeWidth={rain ? .7 : 1 + layer * .7} opacity={rain ? .36 : .79}>
        <path id={id + "dust" + layer} d={path} vectorEffect="non-scaling-stroke" />
        <use href={`#${id}dust${layer}`} y="253" />
      </g>;
    })}
  </Panorama>;
}

const SceneryArt = memo(function SceneryArt({ arena }: { arena: number }) {
  const id = useId();
  const { Scene, sky, light, accent } = stages[arena];
  return <svg width="100%" height="100%" focusable="false">
    <defs>
      <Gradient id={id + "sky"} colors={sky} />
      {[light, accent].map((color, i) => <radialGradient key={color} id={id + (i ? "flare" : "glow")}>
        <stop stopColor={color} stopOpacity=".92" />
        <stop offset="1" stopColor={color} stopOpacity="0" />
      </radialGradient>)}
      <linearGradient id={id + "shade"} x2="0" y2="1">
        <stop stopColor="#030519" stopOpacity=".32" />
        <stop offset=".34" stopColor="#030519" stopOpacity=".08" />
        <stop offset=".92" stopColor="#030519" stopOpacity=".46" />
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id}sky)`} />
    <Scene id={id} />
    <rect width="100%" height="84%" fill={`url(#${id}shade)`} />
    <Particles id={id} arena={arena} />
    <Platform id={id} arena={arena} />
  </svg>;
});

export function StageScenery({ arena, paused }: { arena: number; paused: boolean }) {
  const index = stages[arena] ? arena : 0;
  return <div className="stage-scenery" data-stage={index} data-paused={paused} aria-hidden="true">
    <SceneryArt arena={index} />
  </div>;
}
