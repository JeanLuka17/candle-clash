// Anchors in the original 600 × 840 portraits. Follow the brow and the angle
// of each shoulder, including the two guardians facing left in three-quarter view.
const fittings = [
  { brow: "translate(352 207) rotate(-6) scale(.92)", left: "translate(8 411) rotate(8)", right: "translate(591 407) rotate(-6)" },
  { brow: "translate(300 174)", left: "translate(2 395) rotate(-9)", right: "translate(598 395) rotate(9)" },
  { brow: "translate(227 212) rotate(-14) scale(.84)", left: "translate(-24 460) scale(.74)", right: "translate(596 398) rotate(-12)" },
  { brow: "translate(201 196) rotate(-13) scale(.8)", left: "translate(-30 493) scale(.65)", right: "translate(588 377) rotate(17) scale(1.18)" },
  { brow: "translate(290 203) rotate(-5) scale(.91)", left: "translate(6 402) rotate(-8)", right: "translate(594 388) rotate(5)" },
];

function Crest({ rank }: { rank: number }) {
  switch (rank) {
    case 1: // Twin chevrons
      return <>
        <path d="M-84-36 0-7l84-29-48 56L0 48l-36-28Z" />
        <path fill="currentColor" d="M-76-29 0-1l76-28-22 24L0 17-54-5Z" />
        <path fill="white" d="M-36 10 0 23l36-13L0 39Z" />
      </>;
    case 2: // Split crystal
      return <>
        <path d="M0-89 38-26l65-36L44 16 0 52-44 16l-59-78 65 36Z" />
        <path fill="currentColor" d="M0-78 31-21 0 41-31-21ZM-91-49-41-21-25 14ZM91-49 41-21 25 14Z" />
        <path fill="var(--skin-flare)" d="M0-78 31-21 0-9-31-21Z" />
        <path fill="white" d="M0-78V-9l-14-9Z" />
      </>;
    case 3: // Solar crown
      return <>
        <path d="M0-102 40-27l73-57-37 93L0 51-76 9l-37-93 73 57Z" />
        <path fill="currentColor" d="M0-88 36-16l65-53L66-1 0 40-66-1l-35-68 65 53Z" />
        <path fill="var(--skin-flare)" d="M0-88V40L-36-16ZM36-16l65-53L66-1ZM-36-16l-65-53 35 68Z" />
        <path d="M0-49 28-9 0 27-28-9Z" />
        <path fill="white" d="M0-36 13-9 0 14-13-9Z" />
      </>;
    default: // Eclipsed star
      return <>
        <path d="M-115-82Q0 48 115-82 88 8 0 44-88 8-115-82Z" />
        <path fill="var(--skin-flare)" d="M-101-60Q0 46 101-60 74 4 0 26-74 4-101-60Z" />
        <circle cy="-30" r="49" stroke="currentColor" strokeWidth="7" />
        <path fill="currentColor" d="M0-124 21-49 79-29 20-11 0 53-20-11-79-29-21-49Z" />
        <path fill="white" d="M0-91 9-37 48-29 9-20 0 28-9-20-48-29-9-37Z" />
      </>;
  }
}

function Pauldron({ rank }: { rank: number }) {
  return <>
    {rank === 2 && <path fill="currentColor" d="M0 68 8-80 63 23 70-32 124 116Z" />}
    {rank === 3 && <path fill="var(--skin-flare)" d="M4 88-4-106 77 6 62-57 153 101Z" />}
    {rank === 4 && <path fill="var(--skin-flare)" d="M20-128Q-12-3 162 84L77 115Q-33 36 20-128Z" />}
    <path d="M-40 49 65 0 193 145 66 99-19 152Z" />
    <path fill="currentColor" d="M-32 53 64 8 173 130 65 71-26 111Z" />
    <path fill="var(--skin-flare)" d="M64 8 65 71-26 111Z" />
    <path fill="white" d="M-32 53 64 8 141 94 60 30Z" />
    <path d="M30 56 64 37 98 75 64 98Z" />
    <path fill="var(--skin-flare)" d="M48 60 63 49 82 72 64 85Z" />
  </>;
}

export function GuardianSkin({ asset, rank }: { asset: number; rank: number }) {
  const fit = fittings[asset];
  if (!fit) return null;
  return (
    <svg className="cc-regalia" viewBox="0 0 600 840" aria-hidden>
      <g transform={fit.left}><Pauldron rank={rank} /></g>
      <g transform={`${fit.right} scale(-1 1)`}><Pauldron rank={rank} /></g>
      <g transform={fit.brow}><Crest rank={rank} /></g>
      {rank === 4 && (
        <path fill="white" d="M57 141l6 39 23 7-23 6-6 39-6-39-23-6 23-7ZM533 244l7 45 29 8-29 7-7 45-7-45-29-7 29-8Z" />
      )}
    </svg>
  );
}
