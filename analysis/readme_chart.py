"""README chart: share of duels each common card decides, uniform power vs the
deployed power table, with the real 60 s moves recorded from the ER oracle.

Reads analysis/data/results.json (written by volatility.py) and writes
analysis/charts/readme_decisive.svg. Standard library only.

    python3 analysis/readme_chart.py
"""

import json
from pathlib import Path

HERE = Path(__file__).parent
SRC = "er"  # 1 439 real 60 s windows from the ER oracle
BEFORE, AFTER = "actual", "propuesta: mediana"
ASSETS = ["SOL", "BTC", "ETH", "BONK", "PEPE"]

# Validated categorical slots 1 and 2 on a white surface (dataviz palette);
# orange is under 3:1 contrast, so every value is labeled.
SURFACE, INK, INK2, GRID = "#ffffff", "#191919", "#666666", "#e6e6e6"
C_AFTER, C_BEFORE = "#257de0", "#f47230"

W, H = 720, 400
LEFT, RIGHT, TOP, ROW = 96, 40, 156, 40
X0, X1 = 20.0, 34.0  # percent


def x(v: float) -> float:
    return LEFT + (v - X0) / (X1 - X0) * (W - LEFT - RIGHT)


def main() -> None:
    sim = json.loads((HERE / "data" / "results.json").read_text())["simulation"][SRC]
    before = {a: sim[BEFORE]["decisive_rate"][a] * 100 for a in ASSETS}
    after = {a: sim[AFTER]["decisive_rate"][a] * 100 for a in ASSETS}
    spread_b = max(before.values()) - min(before.values())
    spread_a = max(after.values()) - min(after.values())

    font = "font-family=\"-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif\""
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" {font} '
        f'role="img" aria-labelledby="t d">',
        '<title id="t">Share of duels each card decides: uniform power vs balanced power</title>',
        '<desc id="d">'
        + "; ".join(f"{a}: {before[a]:.1f}% uniform, {after[a]:.1f}% balanced" for a in ASSETS)
        + "</desc>",
        f'<rect width="{W}" height="{H}" rx="12" fill="{SURFACE}"/>',
        f'<text x="24" y="36" font-size="18" font-weight="600" fill="{INK}">'
        "Volatility-balanced power: every asset matters about equally</text>",
        f'<text x="24" y="58" font-size="13" fill="{INK2}">'
        "Share of duels a common card decides (flipping its LONG/SHORT flips the winner).</text>",
        f'<text x="24" y="76" font-size="13" fill="{INK2}">'
        "200,000 simulated duels per table, on 1,439 real 60 s price windows</text>",
        f'<text x="24" y="94" font-size="13" fill="{INK2}">'
        "recorded from the MagicBlock ER oracle.</text>",
    ]
    # legend
    ly = 122
    out += [
        f'<circle cx="30" cy="{ly - 4}" r="6" fill="{C_BEFORE}"/>',
        f'<text x="42" y="{ly}" font-size="13" fill="{INK}">Uniform power (before): spread {spread_b:.1f} pp</text>',
        f'<circle cx="30" cy="{ly + 16}" r="6" fill="{C_AFTER}"/>',
        f'<text x="42" y="{ly + 20}" font-size="13" fill="{INK}">Balanced table (deployed): spread {spread_a:.1f} pp</text>',
    ]
    # grid + axis
    top_grid, bottom = TOP + 6, TOP + 18 + ROW * (len(ASSETS) - 1) + 22
    for v in range(int(X0), int(X1) + 1, 2):
        out.append(f'<line x1="{x(v):.1f}" y1="{top_grid}" x2="{x(v):.1f}" y2="{bottom}" stroke="{GRID}" stroke-width="1"/>')
        out.append(
            f'<text x="{x(v):.1f}" y="{bottom + 18}" font-size="12" fill="{INK2}" text-anchor="middle" '
            f'style="font-variant-numeric:tabular-nums">{v}%</text>'
        )
    # rows
    for i, a in enumerate(ASSETS):
        y = TOP + 18 + ROW * i
        b, f = before[a], after[a]
        out.append(f'<text x="{LEFT - 16}" y="{y + 5}" font-size="14" font-weight="600" fill="{INK}" text-anchor="end">{a}</text>')
        out.append(f'<line x1="{x(b):.1f}" y1="{y}" x2="{x(f):.1f}" y2="{y}" stroke="#b3b3b3" stroke-width="2"/>')
        for v, c in ((b, C_BEFORE), (f, C_AFTER)):
            out.append(f'<circle cx="{x(v):.1f}" cy="{y}" r="6" fill="{c}" stroke="{SURFACE}" stroke-width="2"/>')
        # value labels on the outer side of each dot
        lo, hi = (b, f) if b < f else (f, b)
        for v in (lo, hi):
            anchor, dx = ("end", -11) if v == lo else ("start", 11)
            out.append(
                f'<text x="{x(v) + dx:.1f}" y="{y + 4}" font-size="12" fill="{INK2}" text-anchor="{anchor}" '
                f'style="font-variant-numeric:tabular-nums">{v:.1f}%</text>'
            )
    out.append("</svg>")
    path = HERE / "charts" / "readme_decisive.svg"
    path.write_text("\n".join(out) + "\n")
    print(f"wrote {path} (spread {spread_b:.1f} -> {spread_a:.1f} pp)")


if __name__ == "__main__":
    main()
