import { useId, type CSSProperties, type ReactNode } from "react";
import "../styles/chaos-moves.css";

// All planes use the original 600 × 840 artwork coordinates. Effects inside an
// actor travel with it; effects on sibling planes stay in camera space.
function Plane({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <svg className={`cm-plane ${className}`} viewBox="0 0 600 840">{children}</svg>;
}

function Mirror({ children, axis = 300 }: { children: ReactNode; axis?: number }) {
  return <>{children}<g transform={`translate(${2 * axis} 0) scale(-1 1)`}>{children}</g></>;
}

function cue(start: number, length: number): CSSProperties {
  return { animationDelay: `calc(var(--dur) * ${start})`, animationDuration: `calc(var(--dur) * ${length})` };
}

const each = (count: number, draw: (i: number) => ReactNode) => Array.from({ length: count }, (_, i) => draw(i));
const sparkle = "M0 -30 5 -5 30 0 5 5 0 30 -5 5 -30 0 -5 -5Z";
const silhouettes = {
  bonk: `M48 371 72 345 86 292 81 257 98 220 84 173 85 88 97 48 132 54 192 98 222 131 275 123
    311 130 360 87 443 44 486 38 495 73 491 117 500 105 495 179 481 219 492 235 486 279 492 295
    534 320 499 325 537 363 478 356 505 398 446 388 459 423 429 424 399 446 520 386 523 366
    533 380 599 376 559 412 599 413 561 467 449 535 545 501 599 495 500 576 564 548 369 711
    306 824 0 790 0 701 112 630 0 669 87 546 0 620 14 567 0 557 46 500 58 471 65 498 113 480
    98 448 73 424Z`,
  pepe: `M81 347 90 289 59 283 91 272 46 267 94 262 53 228 102 249 25 188 84 214 47 190 100 201
    59 173 91 181 53 142 87 160 42 88 87 131 75 76 122 143 123 96 144 152 153 125 163 174
    174 158 174 175 224 183 242 163 284 149 326 154 349 170 393 152 392 133 402 148 401 100
    420 131 425 65 436 94 446 55 456 86 485 29 470 101 496 80 472 136 505 124 477 160
    512 145 489 187 550 131 521 181 588 125 527 205 569 184 502 231 547 231 499 246 511 259
    523 295 510 339 486 393 530 451 556 526 542 563 478 594 539 602 431 675 399 744 308 786
    236 738 138 703 36 646 116 650 49 600 56 490 87 438 120 424 101 389Z`,
  nexus: `M108 330 121 259 50 134 129 182 85 42 171 130 156 42 201 143 222 127 199 57 257 108
    300 19 341 109 399 57 377 126 400 143 444 42 429 130 514 42 471 182 550 134 479 259 493 330
    522 316 543 371 520 431 556 454 574 478 541 496 590 475 566 524 599 546 598 610 527 577
    546 639 599 676 493 687 528 732 339 786 300 810 261 786 72 732 107 687 1 676 54 639 73 577
    2 610 1 546 34 524 10 475 59 496 26 478 44 454 80 431 57 371 78 316Z`,
};

function Portrait({ who, className = "" }: { who: keyof typeof silhouettes; className?: string }) {
  const id = `cm-cut-${useId()}`;
  return <Plane className={`cm-cut ${className}`}>
    <defs><clipPath id={id}><path d={silhouettes[who]} /></clipPath></defs>
    <image href={`/art/${who}.webp`} width="600" height="840" clipPath={`url(#${id})`} />
    <path d={silhouettes[who]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </Plane>;
}

function Glints({ points }: { points: number[][] }) {
  return <>{points.map(([x, y, scale = 1], i) =>
    <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
      <path className="cm-glint" style={cue(.24 + i * .075, .48)} d={sparkle} fill="#fffbd2" />
    </g>
  )}</>;
}

// Blitz · BONK
function SonicDash() {
  return <>
    <Plane>
      <g transform="rotate(-12 300 300)">
        {each(16, i => <path key={i} className="cm-speed" style={cue(.025 * (i * 7 % 16), .48)}
          fill={["#ffab31", "#fe3c44", "#72faff", "#fff3c0"][i % 4]}
          d={`M-1100 ${18 + 43 * i}l760 -${4 + i % 3 * 6} 1350 3 -1250 6Z`} />)}
      </g>
      {[0, 1, 2].map(i => <g key={i} transform="translate(420 340) rotate(-12)">
        <g className="cm-mach" style={cue(.12 + i * .115, .53)} fill="none" stroke="#85faff">
          <ellipse rx="102" ry="303" strokeWidth="8" />
          <path d="M80 -216C-125 -642 -195 425 29 338" strokeWidth="3" />
        </g>
      </g>)}
    </Plane>
    <div className="cm-actor cm-dash">
      <Portrait who="bonk" />
      <Plane><Glints points={[[119, 273], [302, 266, 1.65]]} /></Plane>
    </div>
    <Plane>
      <g className="cm-trace" style={cue(.27, .61)} fill="none" strokeLinecap="round">
        <path pathLength="1" stroke="#fa4836" strokeWidth="22" d="M1360 241Q-425 901 -27 400" />
        <path pathLength="1" stroke="#fff297" strokeWidth="8" d="M1280 231Q-418 897 -19 395" />
        <path pathLength="1" stroke="#6bf4ff" strokeWidth="4" d="M1210 362Q-155 822 5 544" />
      </g>
    </Plane>
  </>;
}

function Hammer() {
  return <>
    <div className="cm-actor cm-windup"><Portrait who="bonk" /></div>
    <Plane>
      <g className="cm-trace" style={cue(.21, .42)} fill="none">
        <path pathLength="1" stroke="#ff632b" strokeWidth="55" d="M628 222Q137 88 134 602" />
        <path pathLength="1" stroke="#ffed84" strokeWidth="17" d="M594 166Q95 96 96 589" />
      </g>
      <g transform="translate(141 617)">
        <g className="cm-impact" style={cue(.432, .51)}>
          <path stroke="#300e27" strokeWidth="8" fill="#ff492c" d="M-74 -59 -220 -228 -92 -156 -95 -291 -27 -146 71 -232 61 -109 339 -184 150 -36 389 -18 130 38 226 149 38 77 -10 169 -46 64 -281 133 -137 14 -326 -39Z" />
          <path fill="#ffef70" d="M-41 -22 -145 -150 -38 -95 -31 -179 18 -78 173 -125 77 -26 286 -12 71 18 135 85 8 51 -19 98 -34 32 -157 69 -79 5 -185 -28Z" />
          {each(14, i => <circle key={i} transform={`rotate(${i * 26})`} cx={i % 2 ? 211 : 254} r={i % 2 ? 6 : 12} fill="#ffe97c" />)}
        </g>
      </g>
      <g className="cm-mallet" stroke="#180d26" strokeWidth="9" strokeLinejoin="round">
        <path fill="#ff953e" d="M151 488 461 494 481 514 462 543 151 537Z" />
        <path stroke="#ffe88a" strokeWidth="8" d="M226 500 451 506" />
        <path fill="#42254e" d="M328 483 441 484 446 550 332 548Z" />
        <path stroke="#ca5561" d="M342 490 361 543M371 490 390 543M400 490 419 543" />
        <path fill="#d62136" d="M63 405H212V606H63Z" />
        <path fill="#ff5635" stroke="none" d="M72 418H165L99 578H72Z" />
        <path fill="#ffcd40" d="M48 391H227V432H48ZM48 580H227V624H48Z" />
        <path stroke="#fff9b0" strokeWidth="8" d="M61 403H207M61 593H207" />
        <path fill="#ffed5e" strokeWidth="6" d="M133 448H180L147 492H183L95 565 119 516H91Z" />
        <g stroke="none"><Glints points={[[48, 594], [224, 393], [388, 554, 1.4]]} /></g>
      </g>
    </Plane>
  </>;
}

function RocketMode() {
  return <>
    <Plane>
      {each(15, i => <path key={i} className="cm-liftoff" style={cue(.24 + (i * 7 % 15) * .025, .34)}
        fill={i % 2 ? "#ffd85c" : "#54ecff"} d={`M${-330 + i * 91} -560l5 475 -8 155Z`} />)}
    </Plane>
    <div className="cm-actor cm-rocket">
      <Portrait who="bonk" />
      <Plane>
        <Mirror>
          <g transform="translate(40 540) rotate(8)">
            <g className="cm-exhaust">
              <path fill="#ff481f" d="M-45 0 -70 236 -40 209 6 643 47 168 62 202 45 0Z" />
              <path fill="#ffed68" d="M-36 0 -43 154 -19 116 3 414 31 136 44 146 36 0Z" />
              <path fill="#eafffa" d="M-29 0 0 207 29 0Z" />
            </g>
            <g stroke="#161333" strokeWidth="8" strokeLinejoin="round">
              <path fill="#e82a35" d="M-41 -94 -82 -24V37L0 -36 77 37V-24L41 -94Z" />
              <path fill="#e6f9ff" d="M-32 0Q-92 -152 0 -224Q92 -152 32 0Z" />
              <path fill="#ff4737" d="M-46 -141Q-36 -202 0 -224Q36 -202 46 -141Z" />
              <circle cy="-87" r="26" fill="#30ddfd" />
              <path fill="#483965" d="M-31 -21H31L46 12H-46Z" />
            </g>
          </g>
        </Mirror>
        <Glints points={[[302, 266, 1.8], [169, 581, 1.4]]} />
      </Plane>
    </div>
  </>;
}

function InfiniteCombo() {
  return <>
    <Plane>
      <path className="cm-trace" style={cue(.02, .93)} pathLength="1" fill="none" stroke="#65eeff" strokeWidth="19"
        d="M300 332C-292 -260 -354 988 300 332S892 924 300 332" />
    </Plane>
    <Portrait who="bonk" className="cm-clone-left" />
    <Portrait who="bonk" className="cm-clone-right" />
    <div className="cm-actor cm-combo"><Portrait who="bonk" /></div>
    <Plane>
      {[0, 1, 2].map(i => <g key={i} transform={i === 1 ? "translate(600 0) scale(-1 1)" : `rotate(${i * 22} 300 526)`}>
        <g className="cm-trace" style={cue(.12 + i * .22, .32)} stroke={i % 2 ? "#6dfaff" : "#ffcf4a"} fill="none">
          {each(3, j => <path key={j} transform={`translate(${j * 35} ${-j * 31})`} strokeWidth={j === 1 ? 16 : 6}
            pathLength="1" d="M-111 18Q24 474 830 782" />)}
        </g>
      </g>)}
    </Plane>
  </>;
}

function VictoryRush() {
  const burst = `cm-burst-${useId()}`;
  return <>
    <Plane>
      <defs>
        <g id={burst}>
          {each(24, j => <g key={j} transform={`rotate(${j * 15}) scale(${j % 2 ? .7 : 1})`}>
            <path d="M-3 53 4 136 0 166 -5 136Z" />
            <circle cy="193" r="6" fill="#fff4bc" />
          </g>)}
        </g>
      </defs>
      {[[66, 232], [558, 158], [-214, 311], [810, 278], [42, 430], [585, 390]].map(([x, y], i) =>
        <g key={i} transform={`translate(${x} ${y})`} color={["#ffb638", "#5ef6ff", "#fe6478"][i % 3]}>
          <path className="cm-trace" style={cue(i * .092, .24)} pathLength="1" d="M32 592Q-24 253 0 0" stroke="currentColor" strokeWidth="5" fill="none" />
          <g className="cm-firework" style={cue(.117 + i * .092, .42)} fill="currentColor">
            <use href={`#${burst}`} />
          </g>
        </g>
      )}
    </Plane>
    <div className="cm-actor cm-rush"><Portrait who="bonk" /></div>
    <Plane>
      <g className="cm-laurel" fill="#ffcf57">
        <Mirror>
          <path fill="none" stroke="#ffcc4a" strokeWidth="8" d="M289 667Q58 635 49 409" />
          {each(7, i => <path key={i} transform={`rotate(${-i * 12} 301 408)`}
            d="M48 443Q9 419 11 371Q52 398 48 443Q45 389 85 358Q89 410 48 443" />)}
        </Mirror>
        <path stroke="#fff6ba" strokeWidth="6" d="M300 582 322 628 377 635 337 672 347 724 300 699 253 724 263 672 223 635 278 628Z" />
        <Glints points={[[49, 438], [548, 399], [300, 650, 1.6]]} />
      </g>
    </Plane>
  </>;
}

// Virox · PEPE
function ToxicSplash() {
  return <>
    <div className="cm-actor cm-spit"><Portrait who="pepe" /></div>
    <Plane>
      <g className="cm-glob" style={cue(.22, .27)}>
        <circle r="82" fill="#76ed20" stroke="#104c42" strokeWidth="8" />
        <circle cy="-14" r="65" fill="#caff45" />
        <ellipse cx="-25" cy="-46" rx="19" ry="10" fill="#f6ffce" />
      </g>
      <g transform="translate(300 568)">
        <g className="cm-splat" style={cue(.414, .586)}>
          <path fill="#50dc23" stroke="#0a5745" strokeWidth="9"
            d="M-130 -26C-159 -127 -284 -67 -272 -156S-80 -42 -94 -140S-52 -211 -20 -134S37 -93 82 -151S162 -193 133 -128S245 -144 242 -82S140 -17 296 -46S462 49 312 23S163 87 100 53S-17 139 -98 74S-207 93 -292 58S-245 19 -350 4S-432 -83 -299 -59S-195 24 -130 -26Z" />
          <path fill="#bcff38"
            d="M-255 -125Q-254 -193 -179 -122T-67 -45Q-76 -213 -42 -127Q15 28 117 -157Q85 -60 99 -33T224 -92Q191 1 275 -16Q354 -35 383 -1Q228 -9 163 20T-21 29Q-217 -24 -278 -32Q-113 18 -171 -47Z" />
          {[-241, -138, 11, 127, 248].map((x, i) =>
            <g transform={`translate(${x} ${i % 2 ? 35 : 15})`} key={x}>
              <path className="cm-drip" style={cue(.5 + .035 * i, .33)} fill="#50dc23"
                d="M-30 0Q-6 4 -13 80C-30 139 30 139 14 79Q3 4 35 0Z" />
            </g>
          )}
          <path fill="none" stroke="#f1ffae" strokeWidth="9" strokeLinecap="round"
            d="M-248 -148Q-227 -158 -188 -119M-67 -151 -49 -105M159 -48 201 -78M-100 15Q-69 48 -8 44" />
        </g>
        {each(18, i => <g key={i} transform={`rotate(${i * 20}) scale(${.6 + i % 4 * .17})`}>
          <path className="cm-droplet" style={cue(.43 + .018 * (i % 4), .42)} fill={i % 2 ? "#c3ff45" : "#6fed37"}
            d="M0 48Q-31 -20 0 -20T0 48" />
        </g>)}
      </g>
    </Plane>
  </>;
}

function Rain({ front }: { front: boolean }) {
  return <Plane>
    {each(front ? 14 : 34, i => {
      const lane = front ? (i % 2 ? 500 : -80) + i * 59 % 170 : -590 + i * 257 % 1740;
      const y = 530 + i * 19 % 175;
      const start = .015 + (i * 17 % 53) / 100;
      return <g key={i} transform={`translate(${lane} ${y})`}>
        <g transform={`rotate(15) scale(${front ? 1 : .64})`}>
          <g className="cm-fall" style={cue(start, .29)}>
            <path fill="#92ff30" d="M0 -327Q2 -82 13 -26C32 26 -26 19 -12 -25Q-4 -53 0 -327Z" />
            <path fill="#f1ffa3" d="M0 -81Q3 -29 6 -12Q7 -3 0 1Z" />
          </g>
        </g>
        {front && <g className="cm-puddle" style={cue(start + .269, .15)}>
          <ellipse rx="89" ry="16" fill="none" stroke="#acfc37" strokeWidth="5" />
          <path fill="#ddff61" d="M0 5Q-5 -33 -39 -50Q-17 -19 -20 0H20Q17 -20 43 -62Q5 -42 0 5" />
        </g>}
      </g>;
    })}
  </Plane>;
}

function AcidRain() {
  return <>
    <Rain front={false} />
    <div className="cm-actor cm-rain">
      <Portrait who="pepe" />
      <Plane><Glints points={[[175, 274, 1.4], [415, 249, 1.4]]} /></Plane>
    </div>
    <Rain front />
  </>;
}

const spiral = "M0 0a4 4 0 0 1 8 0 8 8 0 0 1 -16 0 12 12 0 0 1 24 0 16 16 0 0 1 -32 0 20 20 0 0 1 40 0 24 24 0 0 1 -48 0 28 28 0 0 1 56 0 32 32 0 0 1 -64 0 36 36 0 0 1 72 0";

function MindTrick() {
  return <>
    <Plane>
      <g transform="translate(300 302)">
        <g className="cm-hypnosis" fill="none">
          {each(8, i => <path key={i} transform={`rotate(${45 * i})`} d="M53 42Q730 53 567 572Q651 103 53 42"
            fill={i % 2 ? "#ff509b" : "#9341ff"} opacity=".54" />)}
          {each(3, i => <circle key={i} r={372 + i * 118} stroke="#f472ff" strokeDasharray="120 24 8 24" strokeWidth="4" />)}
        </g>
      </g>
    </Plane>
    <div className="cm-actor cm-trick">
      <Portrait who="pepe" />
      <Plane>
        {[[180, 274, 1], [414, 255, -1]].map(([x, y, side]) =>
          <g key={x} transform={`translate(${x} ${y}) rotate(${side * 16}) scale(${side * 1.31} .98)`}>
            <circle r="36" fill="#9d135c" />
            <path className="cm-spiral" fill="none" stroke="#ffe2fc" strokeWidth="5" d={spiral} />
          </g>
        )}
        <g transform="translate(300 103) rotate(-5)">
          <g className="cm-third-eye">
            <path fill="#4d134d" stroke="#ff7cd8" strokeWidth="6" d="M-109 0Q0 -114 109 0Q0 114 -109 0Z" />
            <circle r="44" fill="#ff73cb" stroke="#ffe1ec" strokeWidth="4" />
            <path fill="#300f43" d="M0 -39Q43 0 0 39Q-43 0 0 -39" />
            <circle cx="-16" cy="-19" r="10" fill="#fff" />
            <path stroke="#ffd798" strokeWidth="5" d="M0 -72V-98M-51 -61 -66 -85M51 -61 66 -85" />
          </g>
        </g>
      </Plane>
    </div>
  </>;
}

function Mutation() {
  return <div className="cm-actor cm-mutation">
    <Plane>
      <Mirror>
        {[0, 1, 2].map(i => <g key={i} transform={`translate(138 537) rotate(${-29 * i}) scale(${1 - i * .09})`}>
          <g className="cm-tendril" style={cue(.15 + i * .084, .53)}>
            <path fill="#582690" stroke="#df6aff" strokeWidth="6"
              d="M34 83Q-197 -3 -130 -193T-147 -416Q-29 -400 -46 -217T58 -41L51 23Z" />
            <path fill="#ff69b8" d="M-139 -409Q-50 -386 -77 -190Q-92 -98 -4 -29Q-130 -40 -97 -234Q-76 -363 -139 -409" />
            <path fill="#adff83" d="M-76 -328 -26 -358 -59 -290ZM-69 -256 -18 -273 -58 -212ZM-56 -175 5 -170 -50 -131Z" />
          </g>
        </g>)}
      </Mirror>
    </Plane>
    <Portrait who="pepe" />
    <Portrait who="pepe" className="cm-mutant" />
    <Plane>
      <Mirror>
        <g className="cm-horn">
          <path fill="#863dca" stroke="#311651" strokeWidth="8" d="M175 197Q18 145 61 -39Q80 98 232 154L218 188Z" />
          <path fill="#ec93ff" d="M61 -20Q57 103 201 162L180 177Q62 130 61 -20" />
          <path fill="#b6ff5a" d="M218 426 240 432 229 481ZM180 418 198 427 198 460Z" />
        </g>
      </Mirror>
    </Plane>
  </div>;
}

function MemeOverlord() {
  return <>
    <Plane>
      <g className="cm-seat" stroke="#ffbf46" strokeWidth="7" strokeLinejoin="round">
        <path fill="#4c164f" d="M300 44 522 169 554 638H46L78 169Z" />
        <Mirror>
          <path fill="#30203c" d="M78 532 -58 307 33 351 -6 97 124 226 156 622 4 657 -40 500Z" />
          <path fill="#ffda72" d="M34 340 0 110 86 249 109 457Z" />
          <path fill="#38d8a5" d="M44 293 29 208 62 261 70 349Z" />
          <path fill="#8e384c" d="M160 259 96 44 272 167Z" />
          <path fill="none" stroke="#fff0aa" d="M48 481 111 590M63 376 107 467" />
        </Mirror>
      </g>
    </Plane>
    <div className="cm-actor cm-overlord">
      <Portrait who="pepe" />
      <Plane>
        <g className="cm-crown" stroke="#602247" strokeWidth="8" strokeLinejoin="round">
          <path fill="#ffb126" d="M154 27 244 106 300 0 356 106 446 27 405 189Q300 164 195 189Z" />
          <path fill="#fff386" stroke="none" d="M167 48 203 156 256 142ZM300 12 249 137 300 113 350 137Z" />
          <path fill="#ffd459" d="M190 162Q300 129 410 162L405 195Q300 165 195 195Z" />
          <path fill="#fd4791" d="M300 77 333 131 300 181 267 131Z" />
          <path stroke="#ffe8d4" strokeWidth="5" d="M299 98 282 130" />
          <Mirror><circle cx="154" cy="31" r="18" fill="#7affac" /></Mirror>
          <circle cy="4" cx="300" r="16" fill="#fff282" />
          <g stroke="none"><Glints points={[[153, 29], [433, 39], [307, 120, 1.4]]} /></g>
        </g>
      </Plane>
    </div>
    <Plane>
      <g className="cm-arms">
        <Mirror>
          <path fill="#72314a" stroke="#ffcf63" strokeWidth="9" d="M9 549 90 514 161 559 126 701 47 688Z" />
          <path fill="#33f8aa" stroke="#fff5ae" strokeWidth="8" d="M45 576 89 551 128 579 91 635Z" />
          <path fill="#ffcb56" d="M10 551 83 651 159 561 91 683Z" />
        </Mirror>
      </g>
    </Plane>
  </>;
}

// NEXUS
function LaserExecution() {
  return <div className="cm-actor cm-execute">
    <Portrait who="nexus" />
    <Plane>
      <g transform="translate(300 272)">
        <g className="cm-lock" fill="none" stroke="#ff4775">
          <circle r="145" strokeDasharray="185 43" strokeWidth="6" />
          {each(4, i => <path key={i} transform={`rotate(${i * 90})`} strokeWidth="4" d="M-46 -179H46M0 -199V-114M-24 -123 0 -99 24 -123" />)}
        </g>
        <g className="cm-laser">
          <path fill="#ed005e" opacity=".37" d="M-2350 -131 0 -39 2350 -131V131L0 39 -2350 131Z" />
          <path fill="#ff1350" d="M-2250 -40 0 -28 2250 -40V40L0 28 -2250 40Z" />
          <path fill="#fff3ef" d="M-2210 -4 0 -13 2210 -4V4L0 13 -2210 4Z" />
          <path stroke="#ff769a" strokeWidth="4" d="M-1950 78 -193 39M210 -43 1877 -80" />
          <path fill="#fff2f2" transform="scale(2 3)" d={sparkle} />
        </g>
        {each(16, i => <g key={i} transform={`rotate(${i * 22.5})`}>
          <path className="cm-spark" style={cue(.37 + (i % 3) * .05, .32)} fill={i % 2 ? "#ff376a" : "#ffc89f"} d="M-4 0 0 -119 4 0 0 36Z" />
        </g>)}
      </g>
    </Plane>
  </div>;
}

function SystemOverride() {
  return <>
    <Plane>
      <Mirror>
        {each(9, i => <g key={i} transform={`translate(55 ${166 + i * 47})`} stroke={i % 3 ? "#fa4a93" : "#50e5ff"} fill="none">
          <path className="cm-circuit" style={cue(i * .023, .74)} pathLength="1" strokeWidth={i % 2 ? 3 : 6}
            d={`M-860 ${-277 + i * 69}H${-352 + 11 * i}L-98 0H0`} />
          <circle className="cm-node" style={cue(.21 + i * .023, .55)} r="10" strokeWidth="5" />
        </g>)}
      </Mirror>
    </Plane>
    <div className="cm-actor cm-override">
      <Portrait who="nexus" />
      <Portrait who="nexus" className="cm-band cm-band-a" />
      <Portrait who="nexus" className="cm-band cm-band-b" />
      <Plane>
        <g className="cm-scan" fill="#62f8ff">
          <path opacity=".27" d="M-44 -39H644V0H-44Z" />
          <path d="M-87 0H687V5H-87ZM-68 -20 -40 3 -68 23ZM668 -20 640 3 668 23Z" />
        </g>
      </Plane>
    </div>
  </>;
}

function BlackHole() {
  return <>
    <div className="cm-actor cm-gravity"><Portrait who="nexus" /></div>
    <Plane>
      <g transform="translate(300 542) rotate(-14)">
        <g className="cm-well">
          <g transform="scale(1 .29)" fill="none">
            <g className="cm-disc">
              {each(7, i => <circle key={i} r={186 + i * 47} stroke={["#ff85e4", "#c573ff", "#7754fe"][i % 3]}
                strokeWidth={17 - i * 2} strokeDasharray={`${219 + 67 * i} 68 64 48`} />)}
            </g>
          </g>
          <circle r="139" fill="#090419" stroke="#ad51ff" strokeWidth="21" />
          <circle r="132" fill="none" stroke="#ffcbf3" strokeWidth="6" />
          <path fill="#eb90ff" d="M-522 -1Q-361 79 -184 20C-56 -23 60 60 209 -8Q386 -87 523 0Q382 -43 234 36C102 105 -92 19 -197 50Q-415 99 -522 -1" />
          <path fill="none" stroke="#fff1dc" strokeWidth="5" d="M-290 45C-160 46 -136 0 0 29S226 -3 316 -19" />
          <path fill="#5125b6" d="M-137 -64A159 159 0 0 1 157 0Q92 -239 -137 -64" />
        </g>
        {each(14, i => <g key={i} transform={`rotate(${i * 137}) scale(${.6 + .12 * (i % 5)})`}>
          <g className="cm-debris" style={cue((i % 7) * .055, .49)}>
            <path fill="#643ab7" stroke="#dd96ff" strokeWidth="3" d="M-18 8 -13 -9 8 -12 24 14 0 22Z" />
            <path fill="#261947" d="M-18 8 1 1 23 14 0 21Z" />
          </g>
        </g>)}
      </g>
    </Plane>
  </>;
}

function OmegaProtocol() {
  return <div className="cm-actor cm-omega">
    <Plane>
      <Mirror>
        {each(4, i => <g key={i} transform={`translate(224 535) rotate(${-16 - 28 * i}) scale(${1 - i * .047})`}>
          <g className="cm-blade" style={cue(.055 + i * .065, .51)}>
            <path fill="#241647" stroke="#ec87ff" strokeWidth="5" d="M-39 0 -83 -349 0 -543 44 -298 38 -118Z" />
            <path fill="#f44380" d="M-40 -52 -70 -346 -9 -498 -38 -317Z" />
            <path fill="#8675df" d="M-25 -144 0 -493 29 -299Z" />
            <path fill="#ffc4ef" d="M-24 -117 24 -301 15 -184Z" />
            <path stroke="#ff4b86" strokeWidth="7" d="M-67 -368 -40 -337M-55 -404 -35 -375M-43 -437 -29 -415" />
          </g>
        </g>)}
      </Mirror>
    </Plane>
    <Portrait who="nexus" />
    <Plane>
      <g transform="translate(300 619)">
        <g className="cm-core" fill="none" stroke="#ff4481">
          <circle r="125" strokeDasharray="108 23" strokeWidth="10" />
          <path stroke="#ffc4ed" strokeWidth="5" d="M0 -172 149 -86V86L0 172 -149 86V-86Z" />
          {each(6, i => <path key={i} transform={`rotate(${i * 60})`} strokeWidth="7" fill="#4d154b"
            d="M-28 -128 -14 -177 0 -209 14 -177 28 -128 0 -149Z" />)}
        </g>
        <g className="cm-discharge">
          {each(12, i => <path key={i} transform={`rotate(${i * 30 + 15})`} fill={i % 2 ? "#fc437c" : "#ffb7cc"}
            d="M0 -80 -13 -155 0 -428 13 -155Z" />)}
          <circle r="61" fill="#fd326c" />
          <path fill="#fff0c9" transform="scale(5)" d={sparkle} />
        </g>
      </g>
    </Plane>
  </div>;
}

function GameOver() {
  return <div className="cm-actor cm-shutdown">
    <Plane>
      <g className="cm-eclipse" stroke="#ff305e" fill="none">
        <circle cx="300" cy="343" r="343" strokeWidth="19" strokeDasharray="149 31" />
        <circle cx="300" cy="343" r="319" strokeWidth="4" />
        <circle cx="300" cy="343" r="366" strokeWidth="14" strokeDasharray="5 22" />
      </g>
    </Plane>
    <Portrait who="nexus" />
    <Plane>
      {each(34, i => <g key={i} transform={`translate(${(i * 173 % 990) - 195} ${642 + (i * 41 % 120)})`}>
        <rect className="cm-pixel" style={cue(.06 + (i * 7 % 34) * .014, .43)} fill={i % 3 ? "#ff3e6e" : "#aa78ff"}
          width={7 + (i % 4) * 7} height={7 + (i % 4) * 7} />
      </g>)}
      <g transform="translate(300 554)">
        <g className="cm-skull">
          <Mirror axis={0}>
            <path fill="#270d2a" stroke="#ff3869" strokeWidth="11" d="M6 -122H-72V-103H-106V-70H-127V30H-104V51H-68V98H6" />
            <path fill="#fc4171" d="M-4 -101H-63V-82H-87V-62H-105V18H-85V31H-47V79H-28V48H-9V79H0V25H-18V7H0V-101Z" />
            <path fill="#280528" d="M-84 -50H-65V-33H-48V-50H-29V-31H-46V-14H-29V5H-48V-12H-65V5H-84V-14H-67V-31H-84Z" />
            <path fill="#ff5682" d="M-151 -44 -186 0 -151 44H-179L-214 0 -179 -44Z" />
          </Mirror>
          <path stroke="#ff4277" strokeWidth="11" d="M0 -102V7" />
        </g>
      </g>
    </Plane>
  </div>;
}

const moves = [
  [SonicDash, Hammer, RocketMode, InfiniteCombo, VictoryRush],
  [ToxicSplash, AcidRain, MindTrick, Mutation, MemeOverlord],
  [LaserExecution, SystemOverride, BlackHole, OmegaProtocol, GameOver],
];

export function ChaosMoves({ asset, variant }: { asset: number; variant: number }) {
  const Move = moves[asset - 3]?.[variant];
  if (!Move) return null;
  return <div className="cm-stage" aria-hidden="true">
    <div className="cm-frame" key={`${asset}-${variant}`}><Move /></div>
  </div>;
}
