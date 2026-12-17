import type { ReactNode } from "react";
import { COMBO, VICTORY } from "../lib/moves";
import "../styles/extra-moves.css";

type Move = { variant: number; src: string };
const sides = [-1, 1];
const repeat = (n: number, draw: (i: number) => ReactNode) => Array.from({length: n}, (_, i) => draw(i));
const cue = (start: number, length: number) => ({
  animationDelay: `calc(var(--dur) * ${start})`,
  animationDuration: `calc(var(--dur) * ${length})`,
});

// Both effect planes share an origin at the portrait's center. Static poses
// compose a complete frame too, for manual previews with reduced motion.
function Plane({children}: {children: ReactNode}) {
  return <svg className="em-plane" viewBox="0 0 600 600" fill="currentColor">
    <g transform="translate(300 300)">{children}</g>
  </svg>;
}

function Scene({src, motion, back, children, echoes}: {
  src: string; motion: string; back?: ReactNode; children: ReactNode; echoes?: boolean;
}) {
  return <>
    {back && <Plane>{back}</Plane>}
    {echoes && sides.map(side => <div key={side} className="em-reflection" style={{transform: `scaleX(${side})`}}>
      <img className="em-echo" src={src} alt=""/>
    </div>)}
    <img src={src} className={`em-portrait em-${motion}`} alt=""/>
    <Plane>{children}</Plane>
  </>;
}

function Wave({at, tilt = 1}: {at: number; tilt?: number}) {
  return <g transform={`scale(1 ${tilt})`} fill="none">
    <g className="em-wave" style={cue(at, .48)}>
      <circle r="206" stroke="currentColor" strokeWidth="21" opacity=".65"/>
      <circle r="212" stroke="white" strokeWidth="5"/>
      <circle r="232" stroke="currentColor" strokeWidth="6" strokeDasharray="78 22 11 9"/>
    </g>
  </g>;
}

function Sparks({at = .34}: {at?: number}) {
  return repeat(16, i => <g key={i} transform={`rotate(${i * 22.5}) scale(${.7 + i % 3 * .2})`}>
    <path className="em-fly" style={cue(at + i % 3 * .025, .46)} fill={i % 2 ? "currentColor" : "white"}
      d="M0 -145 7 -75 0 -43 -6 -69Z"/>
  </g>);
}

function Gleams() {
  return repeat(12, i => <g key={i} transform={`rotate(${i * 30 + 15}) translate(0 ${-230 - i % 3 * 34})`}>
    <path className="em-glint" style={cue(.14 + i * 7 % 12 * .046, .33)} fill="#fffadd"
      d="M0 -38 6 -6 26 0 6 6 0 38 -6 6 -26 0 -6 -6Z"/>
  </g>);
}

function Trace({d, at, width = 14}: {d: string; at: number; width?: number}) {
  return <g className="em-trace" style={cue(at, .52)} fill="none" strokeLinejoin="bevel">
    <path d={d} pathLength="1" stroke="currentColor" strokeWidth={width}/>
    <path d={d} pathLength="1" stroke="white" strokeWidth={width * .32}/>
  </g>;
}

function Ice() {
  return <>
    <path d="M0 -122 31 -51 15 40 0 80 -26 1 -24 -49Z" fill="#58dfff" stroke="#dcffff" strokeWidth="3"/>
    <path d="M0 -120 -23 -49 -5 -22 0 78Z" fill="#fff"/>
    <path d="M-5 -22 30 -51 0 78Z" fill="#3958e8"/>
  </>;
}

function Snowflake() {
  return <g className="em-turn" fill="none" stroke="#d2ffff" strokeWidth="7">
    {repeat(6, i => <path key={i} transform={`rotate(${i * 60})`}
      d="M0 0V-238M-61 -200 0 -143 61 -200M-28 -230 0 -203 28 -230M0 -88 -32 -119 0 -148 32 -119Z"/>)}
  </g>;
}

function Frostfang({variant, src}: Move) {
  switch (variant) {
    case 0: // Two rows of ice teeth snap shut.
      return <Scene src={src} motion="pounce">
        {sides.map(side => <g key={side} transform={`translate(0 ${side * 58}) scale(1 ${side})`}>
          <g className="em-bite">
            {repeat(7, i => <g key={i} transform={`translate(${(i-3)*67} ${110 - Math.abs(i-3)*12}) rotate(${(3-i)*7}) scale(${i === 1 || i === 5 ? 1.18 : .68})`}>
              <Ice/>
            </g>)}
          </g>
        </g>)}
        <Sparks at={.42}/>
      </Scene>;
    case 1:
      return <Scene src={src} motion="howl" back={<circle cy="-91" r="248" fill="#c6fbff" opacity=".74"/>}>
        <g transform="translate(0 45)">{repeat(3, i => <Wave key={i} at={.12 + i * .17}/>)}</g>
      </Scene>;
    case 2:
      return <Scene src={src} motion="brace">
        {repeat(11, i => <g key={i} transform={`translate(${(i - 5) * 89} ${122 + i % 3 * 36})`}>
          <g transform={`rotate(198) scale(${.52 + i % 4 * .18})`}>
            <g className="em-bite" style={cue(i * 7 % 11 * .041, .54)}><Ice/></g>
          </g>
          <Wave at={.22 + i * 7 % 11 * .041} tilt={.12}/>
        </g>)}
      </Scene>;
    case 3:
      return <Scene src={src} motion="dash" echoes back={<Snowflake/>}>
        {repeat(18, i => <g key={i} transform={`translate(${(i % 6 - 3) * 123} ${i * 79 % 540 - 270}) rotate(73) scale(${.22 + i % 3 * .12})`}>
          <g className="em-fly" style={cue(.06 + i * .021, .52)}><Ice/></g>
        </g>)}
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={<>
        {["#77ffda","#82a4ff","#e3a9ff"].map((color,i) => <g key={color} transform={`translate(0 ${i * 42})`} color={color}>
          <Trace at={i * .13} width={55} d="M-870 -6Q-467 -395 -119 -177T821 -319"/>
        </g>)}
        <g transform="scale(1.45)"><Snowflake/></g>
      </>}>
        <Gleams/>
        <g transform="translate(0 184)">
          {[-2,-1,0,1,2].map(i => <g key={i} transform={`rotate(${i * 33}) scale(${i ? .48 : .74})`}>
            <g className="em-rise"><Ice/></g>
          </g>)}
        </g>
      </Scene>;
  }
}

function Toxin() {
  return <>
    <path d="M0 -69Q3 -29 23 -6A29 29 0 1 1 -23 -6Q-8 -25 0 -69Z" fill="#97f521" stroke="#daff7a" strokeWidth="4"/>
    <path d="M-19 5Q-16 -7 -8 -8L-14 12Z" fill="white"/>
  </>;
}

function Stinger() {
  return <>
    <path d="M-44 -26Q-36 -84 27 -81L65 -42Q73 56 -37 134Q7 64 -27 16Z" stroke="#d8ff65" strokeWidth="5" fill="#37205f"/>
    <path d="M-24 4 48 -32Q48 28 -24 119Q16 43 -24 4Z"/>
    <path d="M-24 -13 -13 -56 32 -60Z" fill="#c37bff"/>
  </>;
}

function Venom({variant, src}: Move) {
  switch (variant) {
    case 0:
      return <Scene src={src} motion="lunge">
        <g transform="translate(-42 32) rotate(37)">
          <g className="em-sting">
            {repeat(7, i => <rect key={i} x="-43" y={-110-i*61} width="86" height="59" rx="22" fill="#41236c" stroke="#d678ff" strokeWidth="6"/>)}
            <Stinger/>
          </g>
        </g>
        <g transform="translate(-150 143)"><Sparks at={.4}/></g>
      </Scene>;
    case 1:
      return <Scene src={src} motion="brace">
        {sides.map(side => <g key={side} transform={`translate(0 94) scale(${side} 1)`}>
          <g className="em-clap">
            <path d="M0 -33Q142 -203 276 -55L488 -9 200 60Q96 147 0 62L165 2 97 -46 70 -18Z" fill="#39205e" stroke="#c6ff51" strokeWidth="7"/>
            <path d="M0 -33Q133 -167 236 -67L126 -84 73 -24ZM0 62 120 46 46 88Z"/>
          </g>
        </g>)}
        <g transform="translate(0 94)"><Wave at={.42}/></g>
      </Scene>;
    case 2:
      return <Scene src={src} motion="howl">
        {repeat(13, i => <g key={i} transform={`translate(0 75) rotate(${(i - 6) * 21 + 180})`}>
          <g className="em-fly" style={cue(.16 + i % 5 * .058, .56)}>
            <g transform="translate(0 -182) rotate(180)"><Toxin/></g>
          </g>
        </g>)}
      </Scene>;
    case 3:
      return <Scene src={src} motion="spin">
        <g className="em-vortex">
          {repeat(9, i => <g key={i} transform={`rotate(${40*i})`}>
            <path d="M40 60Q357 -5 160 -267Q298 -30 40 60Z" fill={i % 2 ? "#e990ff" : "currentColor"}/>
            <g transform="translate(166 -251) rotate(-34) scale(.62)"><Toxin/></g>
          </g>)}
        </g>
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
        <path className="em-rise" d="M0 -292 135 -185 292 -305 238 23 343 -67 280 267H0Z" fill="#3b1760" stroke="#ffd872" strokeWidth="10"/>
      </g>)}>
        {sides.map(side => <g key={side} transform={`translate(${side * 204} 97) rotate(${side * 162}) scale(.84)`}>
          <g className="em-rise"><Stinger/></g>
        </g>)}
        <Gleams/>
      </Scene>;
  }
}

const bolt = "M90 -540 -44 -163 35 -183 -70 52 0 32 -130 394";
function Drum() {
  return <>
    <circle r="80" fill="#f24537" stroke="#351838" strokeWidth="10"/>
    <circle r="66" fill="#40235b" stroke="#ffe690" strokeWidth="6"/>
    {repeat(3, i => <path key={i} transform={`rotate(${i * 120})`} fill="#ffe893" d="M0 -12C-35 -47 21 -71 41 -19Q11 -39 18 -19Q13 1 0 -12Z"/>)}
  </>;
}

function Raijin({variant, src}: Move) {
  switch (variant) {
    case 0:
      return <Scene src={src} motion="lunge">
        {sides.map((side,j) => <g key={side} transform={`scale(${side} 1)`}>
          {repeat(3, i => <g key={i} transform={`translate(${i * 69 - 69} 0)`}>
            <Trace d="M-470 -355Q-45 123 451 318" at={.09 + .24*j + i*.036} width={24 - i*5}/>
          </g>)}
        </g>)}
        <Sparks at={.54}/>
      </Scene>;
    case 1:
      return <Scene src={src} motion="brace">
        {[-1,1,0].map((x,i) => <g key={x} transform={`translate(${x * 191} ${x ? 57 : 185})`}>
          <g className="em-hit" style={cue(i*.19, .53)}><Drum/></g>
          <Wave at={.17 + i*.19}/>
        </g>)}
      </Scene>;
    case 2:
      return <Scene src={src} motion="dash" back={<g transform="rotate(63)">
        <Trace d={bolt} width={69} at={.12}/>
        <g transform="translate(103 0)" color="#67eaff"><Trace d={bolt} width={26} at={.22}/></g>
      </g>}>
        <g transform="translate(64 131)"><Sparks/><Wave at={.4} tilt={.38}/></g>
      </Scene>;
    case 3:
      return <Scene src={src} motion="pounce">
        {sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
          {repeat(3,i => <g key={i} transform={`translate(${298 - i*72} 0) rotate(-14)`} color={i % 2 ? "#65edff" : "currentColor"}>
            <Trace d={bolt} at={i*.15 + .05} width={25}/>
          </g>)}
        </g>)}
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={<g className="em-turn">
        <circle r="264" stroke="#ffd766" strokeWidth="11" fill="none"/>
        {repeat(10, i => <g key={i} transform={`rotate(${i*36}) translate(0 -271) scale(.74)`}><Drum/></g>)}
      </g>}>
        <Gleams/>
        <g transform="translate(0 159)">
          <path className="em-rise" d="M-208 -108Q-91 -13 0 -33Q91 -13 208 -108Q164 14 0 24Q-164 14 -208 -108Z" stroke="#fff8b1" strokeWidth="4"/>
        </g>
      </Scene>;
  }
}

function Rock() {
  return <>
    <path d="M-57 0 -29 -48 20 -62 54 -16 40 37 -6 54 -52 32Z" fill="#392644" stroke="currentColor" strokeWidth="5"/>
    <path d="M-57 0 -29 -48 20 -62 -12 -18Z" fill="#ffd69b"/>
    <path d="M-12 -18 20 -62 54 -16 23 -7 -6 54Z" opacity=".8"/>
  </>;
}

function Fist() {
  return <g stroke="#281733" strokeWidth="8" strokeLinejoin="round">
    <path d="M-113 5 -64 -65 96 -46 126 51 58 115 -74 112Z" fill="#713c5d"/>
    {repeat(4, i => <g key={i} transform={`translate(${i * 54 - 82} ${Math.abs(i - 1.5) * 16 - 44})`}>
      <rect x="-30" y="-66" width="60" height="118" rx="15"/>
      <path d="M-20 -17V-49L19 -56Z" fill="#ffeabb" stroke="none"/>
    </g>)}
    <path d="M97 80 68 6 -24 -6 -48 15 -28 51 19 59 34 95"/>
  </g>;
}

function Fracture() {
  return sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
    <Trace at={.32} d="M0 0 72 -25 141 0 214 -48 289 -46 415 -159 472 -141 869 -254" width={29}/>
    <Trace at={.43} d="M214 -48 236 -150 281 -201 297 -332M72 -25 161 53 274 68 310 144 523 153"/>
  </g>);
}

function Titan({variant, src}: Move) {
  switch (variant) {
    case 0:
      return <Scene src={src} motion="lunge">
        <g transform="translate(63 91) rotate(-19)"><Sparks/><g className="em-hit"><Fist/></g></g>
      </Scene>;
    case 1:
      return <Scene src={src} motion="slam">
        <g transform="translate(0 153)"><Wave at={.36} tilt={.24}/><Fracture/></g>
      </Scene>;
    case 2:
      return <Scene src={src} motion="brace">
        {repeat(9, i => <g key={i} transform={`translate(${(i - 4) * 96} ${i * 167 % 316 - 108}) rotate(${i*61})`}>
          <g className="em-hit" style={cue((i * 5 % 9) * .055, .47)}><Rock/></g>
        </g>)}
      </Scene>;
    case 3:
      return <Scene src={src} motion="pounce">
        <g transform="translate(0 71)">
          {sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
            <g className="em-clap"><g transform="translate(119 0) rotate(-88)"><Fist/></g></g>
          </g>)}
          <Sparks at={.43}/><Wave at={.4}/>
        </g>
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
        <g className="em-rise">
          <path fill="#582f52" stroke="#ffae57" strokeWidth="9" d="M0 227 234 -227 368 12 450 -87 791 299H0Z"/>
          <path fill="#ffe2a4" d="M234 -227 142 -48 224 -97 284 -55 300 -108Z"/>
        </g>
      </g>)}>
        <g transform="translate(0 -203)">
          <g className="em-rise">
            <path fill="#ffb32b" stroke="#fff1a5" strokeWidth="6" d="M-101 -65 -44 -15 0 -81 44 -15 101 -65 76 21H-76Z"/>
            <path fill="#cd2d63" d="M0 -45 18 -14 0 8 -18 -14Z"/>
          </g>
        </g>
        <Gleams/>
      </Scene>;
  }
}

function Moon() {
  return <path fill="#fff0b4" d="M87 -207A225 225 0 1 0 206 90A183 183 0 0 1 87 -207Z"/>;
}

function Nyx({variant, src}: Move) {
  switch (variant) {
    case 0:
      return <Scene src={src} motion="spin" back={<Trace at={.06} width={43} d="M-252 -59C-249 -258 390 -184 243 -67L-278 93"/>}>
        {repeat(3, i => <g key={i} transform={`translate(0 ${i * 87 - 45}) rotate(-9) scale(${1-i*.09})`}>
          <Trace at={.12 + i * .14} width={36} d="M-258 -61C-360 96 335 97 261 -66"/>
        </g>)}
      </Scene>;
    case 1:
      return <Scene src={src} motion="pounce">
        {sides.map(side => <g key={side} transform={`translate(0 45) scale(${side} 1)`}>
          <g className="em-sting">
            <path d="M87 -102 192 -149Q221 39 68 172Q136 26 87 -102Z" fill="#fff1ff" stroke="#7f41ea" strokeWidth="8"/>
            <path d="M173 -132Q191 35 68 172Q150 18 122 -112Z"/>
          </g>
        </g>)}
        <g transform="translate(0 123)"><Wave at={.43} tilt={.27}/></g>
      </Scene>;
    case 2:
      return <Scene src={src} motion="howl" back={<g className="em-vortex">
        {repeat(12, i => <path key={i} transform={`rotate(${i*30})`} d="M0 0Q97 458 634 214Q139 537 0 0Z"/>)}
      </g>}>
        <g transform="translate(0 109)">
          <g className="em-eye">
            <path fill="#351042" stroke="#ea8cff" strokeWidth="9" d="M-173 0Q0 -176 173 0Q0 176 -173 0Z"/>
            <circle r="70" fill="#f38cff"/>
            <path fill="#230f44" d="M0 -70Q46 0 0 70Q-46 0 0 -70Z"/>
            <circle cx="-27" cy="-24" r="15" fill="white"/>
          </g>
        </g>
      </Scene>;
    case 3:
      return <Scene src={src} motion="brace" back={<>
        <circle r="274" fill="#ffcf99"/>
        <circle className="em-eclipse" r="261" fill="#160b2c" stroke="#ff99e9" strokeWidth="8"/>
      </>}>
        <g transform="rotate(-20)"><Wave at={.46} tilt={.24}/></g>
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={<g transform="rotate(-32) scale(1.4)">
        <g className="em-rise"><Moon/></g>
      </g>}>
        <Gleams/>
        {sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
          <Trace at={.2} d="M0 223Q277 178 263 -123" width={7}/>
          {repeat(6, i => <g key={i} transform={`rotate(${-i*14}) translate(101 195)`}>
            <path className="em-rise" d="M0 -32 15 0 0 36 -15 0Z" stroke="#ffecad" strokeWidth="3"/>
          </g>)}
        </g>)}
      </Scene>;
  }
}

function Flame() {
  return <>
    <path d="M-47 0Q-51 -24 -24 -55L-21 -26Q8 -64 -7 -113Q64 -54 35 -22L51 -39Q69 37 0 46Q-47 37 -47 0Z" stroke="#ffde9a" strokeWidth="4"/>
    <path d="M0 34Q-42 28 -10 -17L-7 3 15 -41Q43 26 0 34Z" fill="#fff7c7"/>
  </>;
}

function Kitsu({variant, src}: Move) {
  switch (variant) {
    case 0:
      return <Scene src={src} motion="howl">
        {[-2,-1,0,1,2].map((x,i) => <g key={x} transform={`translate(${x * 115} ${167 - x*x*43}) rotate(${x * 10})`}>
          <g className="em-hit" style={cue(.07 + i*.09, .55)}><Flame/></g>
        </g>)}
      </Scene>;
    case 1:
      return <Scene src={src} motion="spin" echoes>
        {sides.map(side => <g key={side} transform={`scale(${side} 1)`}>
          <Trace at={side > 0 ? .1 : .34} width={19} d="M-637 0C-498 -284 331 327 334 6S-195 201 0 310"/>
        </g>)}
        <Gleams/>
      </Scene>;
    case 2:
      return <Scene src={src} motion="brace">
        <g className="em-turn">
          {repeat(8, i => <g key={i} transform={`rotate(${i * 45}) translate(0 -215)`}>
            <g className="em-hit" style={cue(i*.047, .63)}>
              <rect x="-35" y="-72" width="70" height="144" rx="4" fill="#fff0bc" stroke="#ed3973" strokeWidth="6"/>
              <path d="M-23 -46H23M-23 46H23M0 -32 18 0 0 26 -18 0ZM0 -32V34" fill="none" stroke="#a91d46" strokeWidth="5"/>
            </g>
          </g>)}
        </g>
        <Wave at={.44}/>
      </Scene>;
    case 3:
      return <Scene src={src} motion="pounce" back={repeat(9, i => <g key={i} transform={`translate(0 110) rotate(${(i - 4)*28})`}>
        <g className="em-tail" style={cue(Math.abs(i-4)*.047, .78)}>
          <path d="M0 0Q-131 -133 -41 -317Q13 -409 -6 -469C46 -372 128 -318 44 -139Z" stroke="#ffcca6" strokeWidth="7" fill={i%2 ? "#fd4656" : "currentColor"}/>
          <path d="M-50 -297Q10 -399 -6 -469Q41 -388 67 -320L25 -351 7 -268 -13 -336Z" fill="#fff4ce"/>
        </g>
      </g>)}>
        <g transform="translate(0 158)"><Sparks/><Wave at={.39} tilt={.35}/></g>
      </Scene>;
    default:
      return <Scene src={src} motion="ascend" back={<g className="em-rise">
        <circle r="241" fill="#ffe1a5"/>
        <path d="M-375 -271Q0 -218 375 -271L334 -213H-334ZM-298 -157H298V-131H-298ZM-233 -221H-193V286H-233ZM233 -221H193V286H233Z" fill="#e84352" stroke="#671532" strokeWidth="7"/>
      </g>}>
        {repeat(32, i => <g key={i} transform={`translate(${i*139%810 - 405} ${i*83%510 - 255}) rotate(${i*39})`}>
          <path className="em-petal" style={cue((i%11)*.038, .62)} fill={i%2 ? "#ffe5ee" : "currentColor"}
            d="M0 21Q-22 2 -11 -18L-3 -13 3 -22Q19 -3 0 21Z"/>
        </g>)}
        <Gleams/>
      </Scene>;
  }
}

const guardians = [Frostfang, Venom, Raijin, Titan, Nyx, Kitsu];

export function ExtraMoves({asset, variant, src}: Move & {asset: number}) {
  const Guardian = guardians[asset - COMBO - 1];
  if (!Guardian || variant < 0 || variant > VICTORY) return null;
  return <div key={`${asset}-${variant}`} className="em-scene">
    <Guardian variant={variant} src={src}/>
  </div>;
}

// Team signatures sit on the seam, above the existing split-screen burst.
export function FusionEffect({variant}: {variant: number}) {
  return <div className="em-fusion">
    <Plane>
      {variant === 7 && <g className="em-hit" style={cue(.18, .75)}>
        <Snowflake/>
        {repeat(6, i => <g key={i} transform={`rotate(${i * 60}) translate(0 -170) scale(.64)`}><Ice/></g>)}
      </g>}
      {variant === 8 && repeat(3, i => <g key={i} transform={`translate(${(i-1)*98} 0) rotate(31)`} color={i === 1 ? "#59ebff" : "#ffe347"}>
        <Trace d={bolt} width={32} at={.18 + i*.11}/>
      </g>)}
      {variant === 9 && <g className="em-vortex">
        {repeat(12, i => <g key={i} transform={`rotate(${i*30})`}>
          <g className="em-fly" style={cue(.21 + i%3*.075, .55)}>
            <g transform="translate(0 -138) rotate(180)"><Toxin/></g>
          </g>
        </g>)}
      </g>}
      {variant === 10 && <g color="#ffcf4b">
        <Fracture/><Wave at={.36} tilt={.46}/>
        {repeat(8, i => <g key={i} transform={`rotate(${i*45})`}>
          <g className="em-fly" style={cue(.36, .47)}><g transform="translate(0 -116) scale(.62)"><Rock/></g></g>
        </g>)}
      </g>}
      {variant === 11 && <g className="em-turn">
        {sides.map(side => <g key={side} transform={`scale(${side}) translate(-63 0) scale(.55)`}>
          <Moon/><g transform="translate(0 -50)" color={side < 0 ? "#ff78ae" : "#bc84ff"}><Flame/></g>
        </g>)}
      </g>}
    </Plane>
  </div>;
}
