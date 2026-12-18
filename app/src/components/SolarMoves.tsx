import { useId } from "react";
import "../styles/solar-moves.css";

// Work in the portraits' native 600 × 840 space. The eye line is y ≈ 270.
const portraits = [
  {
    art: "sol",
    outline: `M18 61 68 151 75 188 85 175 124 263 148 259 142 236 83 159 100 166 74 136
      119 142 69 67 176 91 213 111 151 16 246 60 235 19 285 46 315 34 365 42 328 91 349 121
      367 171 408 129 461 93 436 181 478 163 455 222 453 255 485 244 524 144 526 175 582 48
      570 204 544 304 581 252 588 263 600 239 600 338 571 378 600 351 600 414 565 435
      600 419 600 474 551 508 600 491 596 547 538 562 594 662 554 644 580 755 446 718 308 812
      191 748 120 704 18 769 44 647 0 665 23 590 0 571 0 489 47 507 0 483 0 413 40 434
      0 382 0 346 42 379 0 339 0 239 15 267 20 258 59 308 32 225Z`,
  },
  {
    art: "btc",
    outline: `M60 23 Q34 120 121 143 L160 147 230 96 300 83 368 96 440 147 479 143
      Q566 120 540 23 Q644 181 510 244 L544 243 597 258 564 319 519 347 485 338 522 416
      564 441 600 483 600 517 571 489 599 538 586 582 598 644 542 612 558 694 469 712 300 795
      131 712 42 694 58 612 2 644 14 582 1 538 29 489 0 517 0 483 36 441 78 416 115 338
      81 347 36 319 3 258 56 243 90 244 Q-44 181 60 23Z`,
  },
  {
    art: "eth",
    outline: `M109 17 239 125 254 124 326 51 314 148 323 150 327 128 364 111 423 54 418 86
      527 3 485 122 439 167 549 143 492 242 585 225 511 324 583 267 524 375 558 333 523 388
      478 409 533 380 463 461 419 470 393 464 413 535 389 586 429 621 514 558 461 636
      600 517 555 620 600 589 556 676 595 723 499 710 556 778 316 822 66 790 5 733 51 662
      0 689 0 639 58 604 0 561 83 586 154 547 135 484 108 470 99 438 106 433 102 390
      76 375 85 327 114 308 55 257 102 272 53 198 125 235 101 184 158 197 105 164 157 183Z`,
  },
];

type Shot = { id: string };
const sides = [-1, 1];
const series = (count: number) => Array.from({ length: count }, (_, i) => i);
const cue = (start: number, length: number) => ({
  animationDelay: `calc(var(--dur) * ${start})`,
  animationDuration: `calc(var(--dur) * ${length})`,
});

function Palette({ id, asset }: Shot & { asset: number }) {
  const { art, outline } = portraits[asset];
  return (
    <defs>
      <linearGradient id={`${id}-fade`} x2="0" y2="1">
        <stop offset=".56" stopColor="white" />
        <stop offset=".8" stopColor="white" stopOpacity=".78" />
        <stop offset="1" stopColor="white" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${id}-foil`} x2=".25" y2="1">
        <stop stopColor="var(--smv-light)" />
        <stop offset=".32" stopColor="var(--smv-hot)" />
        <stop offset=".58" stopColor="var(--smv-deep)" />
        <stop offset=".82" stopColor="var(--smv-hot)" />
        <stop offset="1" stopColor="var(--smv-light)" />
      </linearGradient>
      <linearGradient id={`${id}-tail`} x2="0" y2="1">
        <stop stopColor="var(--smv-deep)" stopOpacity="0" />
        <stop offset=".72" stopColor="var(--smv-hot)" stopOpacity=".75" />
        <stop offset="1" stopColor="var(--smv-light)" />
      </linearGradient>
      <radialGradient id={`${id}-glow`}>
        <stop stopColor="var(--smv-light)" />
        <stop offset=".27" stopColor="var(--smv-hot)" stopOpacity=".62" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
      <path id={`${id}-shape`} d={outline} />
      <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="840">
        <use href={`#${id}-shape`} fill={`url(#${id}-fade)`} />
      </mask>
      <g id={`${id}-art`} mask={`url(#${id}-mask)`}>
        <image href={`/art/${art}.webp`} width="600" height="840" />
        <use href={`#${id}-shape`} fill="none" stroke={`url(#${id}-foil)`} strokeWidth="5" opacity=".72" />
      </g>
      {asset === 2 && (
        <g id={`${id}-gem`} stroke="#d4fbff" strokeWidth="1.5">
          <path d="M0-64 29 7 0 65-29 7Z" fill={`url(#${id}-foil)`} />
          <path d="M0-64 0-9-29 7Z" fill="#e5ffff" />
          <path d="M0-9 29 7 0 22-29 7Z" fill="#237ee8" />
          <path d="M0 22 29 7 0 65Z" fill="#3328b5" />
        </g>
      )}
    </defs>
  );
}

function Gleam({ x, y, at, size = 1 }: { x: number; y: number; at: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path className="smv-gleam" style={cue(at, .28)} d="M0-54 6-6 68 0 6 6 0 54-6 6-68 0-6-6Z" />
    </g>
  );
}

function Wake({ x, y, at, radius, tilt }: { x: number; y: number; at: number; radius: number; tilt: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(1 ${tilt})`} fill="none" stroke="currentColor">
      <g className="smv-wake" style={cue(at, .42)}>
        <circle r={radius} strokeWidth="22" opacity=".35" />
        <circle r={radius} stroke="var(--smv-light)" strokeWidth="5" />
        <circle r={radius * .89} strokeWidth="8" strokeDasharray="213 16 20 18" />
      </g>
    </g>
  );
}

function Sparks({ x, y, at }: { x: number; y: number; at: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {series(13).map(i => (
        <g key={i} transform={`rotate(${i * 13 - 78}) scale(${.4 + (i * 7 % 9) / 10})`}>
          <path className="smv-spark" style={cue(at + i % 3 * .019, .29 + i % 4 * .04)}
            fill={i % 3 ? "var(--smv-hot)" : "var(--smv-light)"} d="M0-98 6-61 0 0-6-48Z" />
        </g>
      ))}
    </g>
  );
}

// Helion — articulated vanes fan out from behind the shoulders.
function Wings({ id, at }: Shot & { at: number }) {
  return sides.map(side => (
    <g key={side} transform={`translate(300 432) scale(${side} 1)`}>
      {series(6).map(i => (
        <g key={i} transform={`rotate(${15 * i - 33}) scale(${1.12 - i * .079})`}>
          <g className="smv-vane" style={cue(at + i * .025, .8 - at)}>
            <path d="M0 0Q254-140 555-119L770-163 639-76 680-81 543-20 225 58Z"
              fill={`url(#${id}-foil)`} stroke="#3a1369" strokeWidth="8" />
            <path d="M72 6 548-85 747-154 553-59Z" fill="#fff3ae" />
            <path d="M192 33 517-39 600-48 512-16Z" fill={i % 2 ? "#ff7243" : "#ad62ff"} />
            <path d="M563-135 696-170 620-141Z" fill="#63fff8" />
          </g>
        </g>
      ))}
    </g>
  ));
}

function SolarSlash({ id }: Shot) {
  return <>
    <Wings id={id} at={.02} />
    <use href={`#${id}-art`} className="smv-slash" />
    {sides.map((side, i) => (
      <g key={side} transform={`translate(300 450) scale(${side} 1) rotate(31)`}>
        <g className="smv-cut" style={cue(.16 + i * .2, .45)}>
          <path d="M-815 135Q-123-161 857 87Q170-17-815 135Z" fill={`url(#${id}-foil)`} />
          <path d="M-815 135Q-123-161 857 87Q-117-119-815 135Z" fill="#fff7d0" />
          <path d="M-719 53Q-193-120 244-45M-221 47Q105 4 555 60" fill="none" stroke="#56fff7" strokeWidth="5" />
        </g>
      </g>
    ))}
    <Sparks x={300} y={450} at={.48} />
    <Gleam x={300} y={450} at={.42} size={1.6} />
  </>;
}

function Meteor({ id, x, at, scale }: Shot & { x: number; at: number; scale: number }) {
  return (
    <g transform={`translate(${x} 550) rotate(29) scale(${scale})`}>
      <g className="smv-meteor" style={cue(at, .4)}>
        <path d="M-44-11-28-441-10-336 9-910 42-64 29 3 0 32Z" fill={`url(#${id}-tail)`} />
        <path d="M-61-402-51-39-67-153ZM5-494 25-28-8-39ZM50-63 36-333 61-211Z" fill="#ffdf8c" />
        <circle r="100" fill={`url(#${id}-glow)`} />
        <path d="M-39-5-28-48 10-59 40-17 26 22-8 36Z" fill="#b43821" stroke="#ffe574" strokeWidth="6" />
        <path d="M-36-6 10-55-4-9 24 19-8 32Z" fill="#ff9f2a" />
      </g>
    </g>
  );
}

function MeteorRain({ id }: Shot) {
  return <>
    {[-420, 457, 53, 904, -218, 712, 254].map((x, i) => (
      <Meteor key={x} id={id} x={x} at={i * .069} scale={.7 + i % 3 * .16} />
    ))}
    <use href={`#${id}-art`} className="smv-rain" />
    {[537, -17].map((x, i) => (
      <g key={x}>
        <Meteor id={id} x={x} at={.12 + i * .235} scale={1.42} />
        <Sparks x={x} y={550} at={.45 + i * .235} />
        <Wake x={x} y={550} at={.46 + i * .235} radius={450} tilt={.25} />
      </g>
    ))}
  </>;
}

function PhoenixDive({ id }: Shot) {
  return <>
    <g className="smv-dive">
      {sides.map(side => (
        <g key={side} transform={`translate(${300 + side * 131} 370) rotate(-29) scale(${side} 1)`}>
          <path className="smv-plume" d="M-75 48Q-334-289-109-943Q-219-386-44-246L-46-565Q32-216 136-226L198-535Q167-128 31 84Z"
            fill={`url(#${id}-tail)`} />
        </g>
      ))}
      {[1, 2].map(i => (
        <g key={i} transform={`translate(${-95 * i} ${-130 * i}) scale(${1 - i * .09})`}>
          <use className="smv-echo" href={`#${id}-art`} style={cue(.27 + .04 * i, .3)} />
        </g>
      ))}
      <use href={`#${id}-art`} />
    </g>
    <Wake x={349} y={564} at={.48} radius={940} tilt={.21} />
    <Sparks x={349} y={564} at={.5} />
    <path className="smv-swoop" d="M-556-440C-240 671 307 771 1195 231C401 929-354 699-556-440Z" fill={`url(#${id}-foil)`} />
  </>;
}

function Supernova({ id }: Shot) {
  return <>
    <g transform="translate(300 482)">
      <g className="smv-corona">
        {series(24).map(i => (
          <path key={i} transform={`rotate(${i * 15}) scale(1 ${i % 2 ? 1 : .7})`}
            d="M0-1070 21-458 0-177-78-558Z" fill={`url(#${id}-tail)`} />
        ))}
      </g>
    </g>
    <use href={`#${id}-art`} className="smv-nova" />
    <g transform="translate(300 482)">
      <g className="smv-core">
        <circle r="204" fill={`url(#${id}-glow)`} />
        <circle r="58" fill={`url(#${id}-foil)`} stroke="#fff3aa" strokeWidth="6" />
        {[0, 60, 120].map(angle => (
          <ellipse key={angle} transform={`rotate(${angle})`} rx="128" ry="73" fill="none"
            stroke="#ffdf61" strokeDasharray="115 12 17 32" strokeWidth="5" />
        ))}
      </g>
    </g>
    <Wake x={300} y={482} at={.46} radius={1030} tilt={.95} />
    <Wake x={300} y={482} at={.53} radius={1190} tilt={.13} />
  </>;
}

function Rebirth({ id }: Shot) {
  return <>
    <g transform="translate(300 280)">
      <g className="smv-sun">
        <circle r="333" fill={`url(#${id}-glow)`} stroke="#ffb448" strokeWidth="7" />
        <circle r="348" fill="none" stroke="var(--smv-light)" strokeWidth="4" strokeDasharray="8 19" />
        {series(28).map(i => (
          <path key={i} transform={`rotate(${i * 360 / 28})`} d="M-21-357 24-505 15-357 3-390Z" fill={`url(#${id}-foil)`} />
        ))}
      </g>
    </g>
    <Wings id={id} at={.21} />
    <use href={`#${id}-art`} className="smv-rebirth" />
    {sides.map(side => (
      <g key={side} transform={`translate(300 607) scale(${side} 1)`}>
        {series(7).map(i => (
          <g key={i} transform={`rotate(${i * 11 - 5}) scale(${1 - i * .052})`}>
            <path className="smv-ember" style={cue(i * .071, .57)} fill={`url(#${id}-tail)`}
              d="M0 0C-128-125 82-208 13-371Q103-298 38-183L87-223Q83-107 0 0Z" />
          </g>
        ))}
      </g>
    ))}
    <Gleam x={348} y={191} at={.6} />
  </>;
}

// Aurum
function GoldenRush({ id }: Shot) {
  return <>
    <g transform="translate(300 302) scale(1 .59)">
      {series(32).map(i => (
        <g key={i} transform={`rotate(${i * 11.25}) scale(${.71 + (i * 5 % 9) / 13})`}>
          <path className="smv-speed" style={cue(.08 + i % 6 * .064, .49)}
            d="M0-1002 16-786 0-80-6-550Z" fill={i % 3 ? "currentColor" : "var(--smv-light)"} />
        </g>
      ))}
    </g>
    <g className="smv-rush">
      <use href={`#${id}-art`} />
      {sides.map(side => (
        <g key={side} transform={`translate(${300 + side * 101} 271) scale(${side} 1)`}>
          <path className="smv-glare" d="M-26 8 2-8 382-79 11 5Z" fill="var(--smv-light)" />
        </g>
      ))}
    </g>
    {sides.map(side => (
      <g key={side} transform={`translate(300 260) scale(${side} 1)`}>
        <g className="smv-tusk">
          <path d="M141 31Q451-21 266-424Q602-15 186 133Z" fill={`url(#${id}-foil)`} />
          <path d="M143 31Q451-21 266-424Q509-5 160 65Z" fill="#fff6c0" />
          <path d="M238 130Q409 47 408-117Q472 49 238 130Z" fill="currentColor" />
        </g>
      </g>
    ))}
  </>;
}

const faults = [
  "M307 534 211 527 168 499 105 491 65 403-7 382-54 301-186 272-208 211-412 165",
  "M277 541 155 562 46 531-23 557-179 516-256 544-348 512-617 538",
  "M301 537 366 504 418 514 514 436 596 424 655 309 723 326 845 179 974 152",
  "M296 542 423 562 475 549 594 575 688 509 812 529 901 475 1096 469",
  "M65 403 5 420-48 397-214 406M-54 301-67 203-155 117M46 531 6 501-83 483",
  "M514 436 546 346 532 303 559 259M655 309 688 219 671 158M688 509 776 419 844 406",
];

function Earthquake({ id }: Shot) {
  return <>
    <use href={`#${id}-art`} className="smv-quake" />
    <Wake x={300} y={535} at={.34} radius={930} tilt={.17} />
    <g fill="none" strokeLinejoin="bevel">
      {faults.map((d, i) => (
        <g key={i} className="smv-fault" style={cue(i < 4 ? .34 : .46, .54)}>
          {[30, 14, 4].map((width, j) => (
            <path key={width} d={d} pathLength="1" stroke={["#33182f", "#ff9c0d", "#fff6c5"][j]}
              strokeWidth={i < 4 ? width : width * .48} />
          ))}
        </g>
      ))}
    </g>
    {series(16).map(i => (
      <g key={i} transform={`translate(${i * 57 - 127} ${529 + i % 3 * 21}) rotate(${i * 4 - 30}) scale(${.4 + i * 3 % 7 / 6})`}>
        <g className="smv-rock" style={cue(.34 + i % 4 * .024, .44)}>
          <path d="M-22-4-11-24 20-10 26 8 4 22-16 19Z" fill="#281c30" stroke="#da7717" strokeWidth="3" />
          <path d="M-22-4-11-24 20-10-1-6-16 19Z" fill={`url(#${id}-foil)`} />
        </g>
      </g>
    ))}
  </>;
}

function IronHorns({ id }: Shot) {
  return <>
    <g className="smv-brace">
      <use href={`#${id}-art`} />
      {sides.map(side => (
        <g key={side} transform={`translate(300 0) scale(${side} 1)`}>
          <path className="smv-temper" pathLength="1" d="M190 194Q316 155 240 23"
            fill="none" stroke={`url(#${id}-foil)`} strokeWidth="29" />
        </g>
      ))}
    </g>
    {sides.map(side => (
      <g key={side} transform={`translate(300 0) scale(${side} 1)`}>
        <g className="smv-guard">
          <path d="M0 40 332 152 310 388 248 494 0 632Z" fill="#78caff" opacity=".11" />
          <path d="M0 40 332 152 310 388 248 494 0 632 198 451 245 370 270 171Z"
            fill={`url(#${id}-foil)`} opacity=".77" />
          <path d="M0 40 332 152 310 388 248 494 0 632M0 76 270 171 245 370 198 451 0 596"
            stroke="#fff2bd" strokeWidth="5" fill="none" />
          {series(4).map(i => (
            <path key={i} transform={`translate(${316 - i * 6} ${171 + i * 53})`}
              d="M0 0-39 22-43 49-3 26Z" fill="#512607" />
          ))}
          <path d="M0 526 108 466 91 521 0 592Z" fill={`url(#${id}-foil)`} />
          <path className="smv-deflect" d="M381 127 356 413 283 536 396 440Z" fill="var(--smv-light)" />
        </g>
      </g>
    ))}
    <Gleam x={300} y={538} at={.37} size={1.4} />
  </>;
}

function BullMarket({ id }: Shot) {
  return <>
    {sides.map(side => (
      <g key={side} transform={`translate(300 346) scale(${side} 1)`}>
        {[1, .62].map((scale, i) => (
          <g key={scale} transform={`scale(${scale})`}>
            <g className="smv-herd" style={cue(i * .135, .81)}>
              <g transform="translate(-300 -270)">
                <use href={`#${id}-art`} />
                <use href={`#${id}-shape`} fill="currentColor" opacity=".24" />
              </g>
            </g>
          </g>
        ))}
      </g>
    ))}
    <use className="smv-leader" href={`#${id}-art`} />
    {[-69, 669, 300].map((x, i) => (
      <g key={x}>
        <Wake x={x} y={531} at={.19 + i * .19} radius={530} tilt={.14} />
        <Sparks x={x} y={557} at={.2 + i * .19} />
      </g>
    ))}
  </>;
}

function GoldenKing({ id }: Shot) {
  return <>
    <g className="smv-wreath">
      {sides.map(side => (
        <g key={side} transform={`translate(300 324) scale(${side} 1)`}>
          <path className="smv-laurel" d="M187.5 324.76A375 375 0 0 0 331.1-176.05" pathLength="1"
            fill="none" stroke="currentColor" strokeWidth="6" />
          {series(9).map(i => (
            <g key={i} transform={`rotate(${60 - i * 11}) translate(375 0)`}>
              <g className="smv-leaf" style={cue(.11 + i * .04, .47)}>
                <path d="M0 0Q-18-84 51-125Q65-50 0 0Z" fill={`url(#${id}-foil)`} />
                <path d="M0 0Q-18-84 51-125Z" fill="#fff4ba" opacity=".61" />
              </g>
            </g>
          ))}
        </g>
      ))}
    </g>
    <use href={`#${id}-art`} className="smv-king" />
    <g className="smv-crown">
      <path d="M149 176 118 78 223 126 300 30 377 126 482 78 451 176 300 207Z"
        fill={`url(#${id}-foil)`} stroke="#fff1ae" strokeWidth="5" />
      <path d="M149 176 118 78 204 162 223 126 300 30 300 207 223 142ZM396 162 482 78 451 176 343 185Z" fill="#ac4710" />
      <path d="M144 160 300 186 456 160 451 179 300 209 149 179Z" fill={`url(#${id}-foil)`} stroke="#fff7cf" strokeWidth="4" />
      <path d="M300 77 335 129 300 181 265 129Z" fill="#ff652a" stroke="#fff8bf" strokeWidth="7" />
      <path d="M300 77 300 129 265 129Z" fill="#ffe69a" />
      <path d="M300 181 300 129 335 129Z" fill="#8f162a" />
      <Gleam x={119} y={78} at={.44} size={.65} />
      <Gleam x={300} y={41} at={.53} />
      <Gleam x={481} y={78} at={.62} size={.65} />
    </g>
  </>;
}

// Etherion — keep the discharge in the moving jaw's coordinate system.
function ThunderBreath({ id }: Shot) {
  const arcs = [
    "M0 0-106 24-87 39-264 64-244 90-471 113-430 139-807 212",
    "M0 0-84 45-151 32-237 51-221 23-413 13-397-17-582-43",
    "M0 0-59 55-104 57-151 98-209 92-299 143-263 156-436 233",
    "M0 0-139 31-116 58-258 73-380 102-347 124-689 168",
  ];
  return (
    <g className="smv-breath">
      <use href={`#${id}-art`} />
      <g transform="translate(154 420)">
        <g className="smv-plasma">
          <circle r="129" fill={`url(#${id}-glow)`} />
          <path d="M0-45 11-8 100-20 13 5 23 52-8 10-99 19-16-4Z" fill="#cffdff" />
          <circle r="45" fill="none" stroke="#74edff" strokeWidth="6" strokeDasharray="39 8" />
        </g>
        <path className="smv-beam" d="M0 0-895 101-820 358Z" fill={`url(#${id}-foil)`} />
        {arcs.map((d, i) => (
          <g key={i} className="smv-bolt" style={cue(.25 + i * .085, .43)} fill="none" strokeLinejoin="bevel">
            <path d={d} pathLength="1" stroke="#385eff" strokeWidth={i ? 21 : 46} />
            <path d={d} pathLength="1" stroke="#66f8ff" strokeWidth={i ? 9 : 27} />
            <path d={d} pathLength="1" stroke="#efffff" strokeWidth={i ? 3 : 11} />
          </g>
        ))}
      </g>
    </g>
  );
}

function CrystalStorm({ id }: Shot) {
  const spiral = (front: boolean) => (
    <g transform={`translate(300 308) scale(${front ? 1 : -1} 1)`}>
      <g className="smv-spiral">
        {series(front ? 7 : 13).map(i => (
          <g key={i} transform={`rotate(${i * 360 / (front ? 7 : 13)}) scale(${.89 + i % 4 * .11})`}>
            <g className="smv-orbit" style={cue(.02 + i % 5 * .043, front ? .72 : .82)}>
              <path d="M-4 0Q-20 148 176 267Q-39 167-4 0Z" fill={`url(#${id}-tail)`} opacity=".75" />
              <use href={`#${id}-gem`} transform={`rotate(29) scale(${front ? 1 : .7})`} />
            </g>
          </g>
        ))}
      </g>
    </g>
  );
  return <>
    {spiral(false)}
    <use href={`#${id}-art`} className="smv-storm" />
    {spiral(true)}
  </>;
}

function DimensionalRift({ id }: Shot) {
  const seam = "M414-165 303 127 365 108 251 358 314 336 243 528 283 506 188 864";
  return <>
    <defs>
      {sides.map(side => (
        <clipPath key={side} id={`${id}-slice${side}`}>
          <path d={`${seam}H${300 + side * 800}V-165Z`} />
        </clipPath>
      ))}
    </defs>
    <g className="smv-gate">
      <ellipse cx="300" cy="299" rx="350" ry="598" fill="#451486" opacity=".39" />
      {sides.map(side => (
        <g key={side} transform={`translate(300 281) skewX(-14) scale(${side} 1)`}>
          <path d="M-25-527 271-287 367-85 343 256-32 582 260 158 270-89Z" fill={`url(#${id}-foil)`} />
          <path d="M105-465 324-313 401-110 374 272 23 544M356-353 459-146 438 95"
            stroke={side < 0 ? "#cd8cff" : "#85faff"} strokeWidth="8" fill="none" />
        </g>
      ))}
    </g>
    {sides.map(side => (
      <g key={side} className={side < 0 ? "smv-slice-l" : "smv-slice-r"}>
        <g clipPath={`url(#${id}-slice${side})`}>
          <use href={`#${id}-art`} />
          <use className="smv-phase" href={`#${id}-shape`} fill={side < 0 ? "#bd61ff" : "#53fcff"} />
        </g>
        <path className="smv-seam" d={seam} stroke={side < 0 ? "#e392ff" : "#afffff"} strokeWidth="7" fill="none" />
      </g>
    ))}
    <Gleam x={265} y={349} at={.45} size={1.5} />
  </>;
}

function AbsoluteZero({ id }: Shot) {
  return <>
    <g transform="translate(300 303)">
      <g className="smv-snow">
        {series(12).map(i => (
          <path key={i} transform={`rotate(${i * 30}) scale(${i % 2 ? 1 : .77})`} fill="none"
            stroke="#8feaff" strokeWidth="9" pathLength="1"
            d="M0 0V-576M0-294-78-370-39-414 0-375 39-414 78-370 0-294M-106-536 0-430 106-536M-47-561 0-514 47-561" />
        ))}
      </g>
    </g>
    <g className="smv-freeze">
      <use href={`#${id}-art`} />
      <use className="smv-frost" href={`#${id}-shape`} fill={`url(#${id}-tail)`} />
    </g>
    {sides.map(side => (
      <g key={side} transform={`translate(300 639) scale(${side} 1)`}>
        {series(7).map(i => (
          <g key={i} transform={`translate(${47 + i * 52} 0) rotate(${6 + i * 5}) scale(${.42 + i * .138} ${.29 + i * .12})`}>
            <g className="smv-ice" style={cue(.53 - i * .067, .4)}>
              <path d="M-69 0-53-386 0-552 53-386 69 0Z" fill={`url(#${id}-foil)`} stroke="#b5ffff" strokeWidth="5" />
              <path d="M0-552-53-386-69 0-7-319Z" fill="#c4faff" />
              <path d="M0-552-7-319 53-386Z" fill="#3d7eff" />
              <path d="M-7-319 53-386 69 0Z" fill="#15249e" opacity=".55" />
            </g>
          </g>
        ))}
      </g>
    ))}
    <Gleam x={104} y={353} at={.49} size={.64} />
    <Gleam x={502} y={411} at={.64} />
  </>;
}

function DragonAscension({ id }: Shot) {
  return <>
    {series(11).map(i => (
      <g key={i} transform={`translate(${i * 112 - 260} 534) scale(${i % 3 === 0 ? 1 : .57})`}>
        <g className="smv-lift" style={cue(i * 7 % 11 * .036, .6)}>
          <path d="M-25 0 0-36 25 0 4 599Z" fill={`url(#${id}-tail)`} transform="rotate(180) translate(0 -573)" />
          <use href={`#${id}-gem`} />
        </g>
      </g>
    ))}
    <g transform="translate(300 247)">
      <g className="smv-diadem" fill="none" stroke="#9bedff">
        <circle r="309" strokeDasharray="90 12 9 12" strokeWidth="8" />
        <circle r="328" strokeWidth="3" />
        {series(8).map(i => (
          <use key={i} href={`#${id}-gem`} transform={`rotate(${i * 45}) translate(0 -327) scale(.77)`} />
        ))}
      </g>
    </g>
    <use href={`#${id}-art`} className="smv-ascend" />
    {[0, 1, 2].map(i => (
      <g key={i} transform={`translate(300 ${420 + i * 45}) rotate(-11)`}>
        <g className="smv-ribbon" style={cue(i * .17, .61)}>
          <path d="M-556-56C-515 142 540 140 530-83C620 164-536 191-556-56Z" fill={`url(#${id}-foil)`} />
          <path d="M-405 70Q-207 176 224 114" stroke="var(--smv-light)" strokeWidth="3" fill="none" />
        </g>
      </g>
    ))}
    <Gleam x={230} y={183} at={.62} size={.76} />
  </>;
}

const moves = [
  [SolarSlash, MeteorRain, PhoenixDive, Supernova, Rebirth],
  [GoldenRush, Earthquake, IronHorns, BullMarket, GoldenKing],
  [ThunderBreath, CrystalStorm, DimensionalRift, AbsoluteZero, DragonAscension],
];

export function SolarMoves({ asset, variant }: { asset: number; variant: number }) {
  const id = `smv-${useId().replace(/:/g, "")}`;
  const Move = moves[asset]?.[variant];
  if (!Move) return null;
  return (
    <div key={`${asset}-${variant}`} className={`smv-scene smv-${portraits[asset].art}`} aria-hidden="true">
      <svg className="smv-stage" viewBox="0 0 600 840">
        <Palette id={id} asset={asset} />
        <ellipse cx="300" cy="305" rx="543" ry="446" fill={`url(#${id}-glow)`} opacity=".58" />
        <Move id={id} />
      </svg>
    </div>
  );
}
