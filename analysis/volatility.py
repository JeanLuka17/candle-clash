"""Volatility-based card power for Candle Clash.

    python3 volatility.py            # download (or reuse cached) data, write REPORT data + charts
    python3 volatility.py --offline  # only use data/ caches

Stdlib only (no numpy/matplotlib): charts are written as SVG files in charts/.

Data
- CoinGecko, last 30 days, hourly closes (the main estimate).
- CoinGecko, last day, 5-minute closes (shorter-horizon cross-check).
- data/er_samples.csv: the MagicBlock ER Pricing Oracle sampled at ~1 Hz by
  sample_er.py, i.e. the exact prices and tick sizes the program sees.

Method
1. Per asset, the typical 60 s move: mean absolute log return (MAR) and std
   (sigma), scaled to 60 s with sqrt(time) (hourly: / sqrt(60); 5-minute:
   / sqrt(5)); the ER sample gives it directly. MAR is the estimator used:
   damage adds up |moves|, and MAR is less dominated by rare jumps than sigma.
2. Asset factor f_a = (1 / MAR_a) ** alpha, scaled so the SMALLEST factor is
   exactly 1.0 (the most volatile asset keeps x1.00). With whole-bps moves a
   factor below 1 turned 1 bps moves into 0 damage; since moves are measured in
   hundredths of a bps (Day 6d) that no longer matters, but the anchor is kept.
   alpha = 1 equalizes expected damage; alpha = 0.5 only halves the gap.
   The factors move a lot with the window (the last 30 days are a crash), so
   the recommended factor is the MEDIAN over four windows: 30 d hourly,
   90 d hourly, 1 d 5-minute and the real 60 s ER moves.
3. power_bps[a][r] = round(10000 * f_a * RARITY[r], to 100 bps).
4. Monte Carlo duels with the program's integer math (duel.rs, MOVE_SCALE), two sources:
   - joint 60 s moves bootstrapped from the 30 d hourly data (keeps cross-asset
     correlation), applied to current on-chain raw prices (keeps tick sizes);
   - real 60 s windows recorded on the ER (exact raw start/end integers).
5. Move resolution: whole bps vs hundredths of a bps with the deployed table,
   also on a quiet-market ER recording (data/er_samples_quiet.csv).
"""

import csv
import json
import math
import random
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE / "data"
CHARTS = HERE / "charts"

ASSETS = ["SOL", "BTC", "ETH", "BONK", "PEPE"]
COINGECKO_IDS = ["solana", "bitcoin", "ethereum", "bonk", "pepe"]
COLORS = ["#9b6bff", "#ff9a1f", "#6f7fff", "#e2a400", "#3aa845"]
EXPONENTS = [-8, -8, -8, -10, -10]
RARITIES = ["Común", "Rara", "Épica", "Legendaria"]
# Current on-chain power (state.rs POWER_BPS_BY_RARITY), same for every asset.
CURRENT_RARITY_BPS = [10_000, 12_500, 15_000, 20_000]
RARITY_MULT = [b / 10_000 for b in CURRENT_RARITY_BPS]
U16_MAX = 65_535
# duel.rs measures moves in hundredths of a bps (MOVE_SCALE = 1_000_000) since
# Day 6d; before that in whole bps (10_000), which truncated quiet 60 s moves to 0.
MOVE_SCALE = 1_000_000
OLD_MOVE_SCALE = 10_000
QUIET_FILE = "er_samples_quiet.csv"
DECK = 3
SIMULATIONS = 200_000
SEED = 11


# ----------------------------------------------------------------------- data

def http_json(url: str, tries: int = 6):
    req = urllib.request.Request(url, headers={"accept": "application/json", "user-agent": "candle-clash-analysis"})
    for k in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429 or k == tries - 1:
                raise
            time.sleep(20 * (k + 1))  # public API rate limit: back off and retry


def coingecko(days: int, offline: bool) -> dict[str, list[tuple[float, float]]]:
    """{asset: [(unix_s, price_usd), ...]}, cached in data/coingecko_<days>d.json."""
    path = DATA / f"coingecko_{days}d.json"
    if not offline and not path.exists():
        out = {}
        for asset, cg in zip(ASSETS, COINGECKO_IDS):
            d = http_json(f"https://api.coingecko.com/api/v3/coins/{cg}/market_chart?vs_currency=usd&days={days}")
            out[asset] = [(ms / 1000, p) for ms, p in d["prices"]]
            time.sleep(6)  # public API rate limit
        out["_fetched_at"] = time.time()
        path.write_text(json.dumps(out))
    raw = json.loads(path.read_text())
    return {a: [tuple(x) for x in raw[a]] for a in ASSETS} | {"_fetched_at": raw.get("_fetched_at")}


def er_samples(name: str = "er_samples.csv") -> list[dict]:
    path = DATA / name
    if not path.exists():
        return []
    with path.open() as f:
        return [
            {"t": float(r["t"]), **{a: int(r[f"{a}_raw"]) for a in ASSETS}}
            for r in csv.DictReader(f)
        ]


# --------------------------------------------------------------- volatility

def log_returns(prices: list[float]) -> list[float]:
    return [math.log(b / a) for a, b in zip(prices, prices[1:]) if a > 0 and b > 0]


def _scale(series: list[tuple[float, float]]) -> float:
    step = statistics.median(b[0] - a[0] for a, b in zip(series, series[1:]))
    return math.sqrt(60 / step)


def sigma_60s_from_series(series: list[tuple[float, float]]) -> float:
    """Std of log returns, scaled from the series' median step to 60 s."""
    return statistics.pstdev(log_returns([p for _, p in series])) * _scale(series)


def mar_60s_from_series(series: list[tuple[float, float]]) -> float:
    """Mean absolute log return, scaled from the series' median step to 60 s."""
    return statistics.fmean(abs(r) for r in log_returns([p for _, p in series])) * _scale(series)


def er_60s_moves(samples: list[dict]) -> dict[str, list[float]]:
    """Log moves over 60 s windows from the ER sample (pairs ~60 s apart, every start)."""
    out = {a: [] for a in ASSETS}
    j = 0
    for i, s in enumerate(samples):
        while j < len(samples) and samples[j]["t"] - s["t"] < 60:
            j += 1
        if j >= len(samples):
            break
        if samples[j]["t"] - s["t"] > 62:  # gap in the recording
            continue
        for a in ASSETS:
            out[a].append(math.log(samples[j][a] / s[a]))
    return out


def er_dead_rate(samples: list[dict], scale: int = MOVE_SCALE) -> dict[str, float]:
    """Share of 60 s windows where the measured move truncates to 0 at `scale`."""
    rates = {}
    for i, a in enumerate(ASSETS):
        dead = 0
        n = 0
        for s, e in zip(samples, samples[60:]):
            if not (58 <= e["t"] - s["t"] <= 62):
                continue
            n += 1
            if move(s[a], e[a], scale) == 0:
                dead += 1
        rates[a] = dead / n if n else float("nan")
    return rates


# ------------------------------------------------------ program's integer math

def tdiv(a: int, b: int) -> int:
    """Integer division truncating toward zero, like Rust's i128 `/`."""
    q = abs(a) // abs(b)
    return q if (a >= 0) == (b > 0) else -q


def move(start: int, end: int, scale: int = MOVE_SCALE) -> int:
    """(end - start) * scale / start: scale 10_000 = whole bps (old), 1_000_000 = cbps (duel.rs)."""
    return tdiv((end - start) * scale, start)


def card_damage(power_bps: int, direction: int, start: int, end: int, scale: int = MOVE_SCALE) -> int:
    """Damage in units of 1 / (scale / 10_000) points: comparable only within one scale."""
    return tdiv(move(start, end, scale) * direction * power_bps, 10_000)


# ----------------------------------------------------------------- proposal

def asset_factors(moves: dict[str, float], alpha: float, anchor: str = "min") -> dict[str, float]:
    """anchor="min": smallest factor = 1.0 (recommended); "geomean": geometric mean = 1.0."""
    raw = {a: (1 / moves[a]) ** alpha for a in ASSETS}
    if anchor == "min":
        ref = min(raw.values())
    else:
        ref = math.exp(statistics.fmean(math.log(v) for v in raw.values()))
    return {a: raw[a] / ref for a in ASSETS}


def power_table(factors: dict[str, float]) -> dict[str, list[int]]:
    table = {}
    for a in ASSETS:
        row = [int(round(10_000 * factors[a] * m / 100) * 100) for m in RARITY_MULT]
        table[a] = [max(100, min(U16_MAX, v)) for v in row]
    return table


# --------------------------------------------------------------- simulation

def joint_hourly_returns(cg30: dict) -> list[list[float]]:
    """Per hour, the 5 assets' log returns (aligned by index; CoinGecko series share timestamps)."""
    n = min(len(cg30[a]) for a in ASSETS)
    rets = [log_returns([p for _, p in cg30[a][:n]]) for a in ASSETS]
    return [list(x) for x in zip(*rets)]


def hist_draw(joint: list[list[float]], levels: dict[str, int]):
    """60 s move = random hour's joint log return / sqrt(60), on today's raw prices."""
    scale = 1 / math.sqrt(60)

    def draw(rng: random.Random):
        r = rng.choice(joint)
        end = {a: max(1, round(levels[a] * math.exp(r[i] * scale))) for i, a in enumerate(ASSETS)}
        return levels, end

    return draw


def er_windows(samples: list[dict]) -> list[tuple[dict, dict]]:
    """Real (start, end) raw prices 60 s apart on the ER."""
    out = []
    j = 0
    for s in samples:
        while j < len(samples) and samples[j]["t"] - s["t"] < 60:
            j += 1
        if j >= len(samples):
            break
        if samples[j]["t"] - s["t"] <= 62:
            out.append((s, samples[j]))
    return out


def er_draw(windows):
    return lambda rng: rng.choice(windows)


def simulate(table: dict[str, list[int]], draw, rng: random.Random, scale: int = MOVE_SCALE):
    """Duels between two random 3-asset common decks with random directions.

    Returns per-asset mean |damage|, share of zero-damage cards, how often the
    card was decisive (flipping its direction flips a decided duel), and the tie rate.
    """
    abs_dmg = {a: 0.0 for a in ASSETS}
    zero = {a: 0 for a in ASSETS}
    decisive = {a: 0 for a in ASSETS}
    count = {a: 0 for a in ASSETS}
    ties = 0
    idx = list(range(len(ASSETS)))
    for _ in range(SIMULATIONS):
        start, end = draw(rng)
        sides = []
        for _side in range(2):
            deck = rng.sample(idx, DECK)
            cards = []
            for i in deck:
                a = ASSETS[i]
                d = rng.choice((1, -1))
                dmg = card_damage(table[a][0], d, start[a], end[a], scale)
                cards.append((a, dmg))
            sides.append(cards)
        totals = [sum(d for _, d in s) for s in sides]
        if totals[0] == totals[1]:
            ties += 1
        for k, s in enumerate(sides):
            other = totals[1 - k]
            for a, dmg in s:
                count[a] += 1
                abs_dmg[a] += abs(dmg)
                zero[a] += dmg == 0
                # Flipping this card's direction changes its side's total by -2*dmg.
                flipped = totals[k] - 2 * dmg
                if totals[k] != other and (totals[k] > other) != (flipped > other):
                    decisive[a] += 1
    pts = scale / 10_000  # damage units per point
    return {
        "mean_abs_damage": {a: abs_dmg[a] / count[a] / pts for a in ASSETS},
        "zero_damage_rate": {a: zero[a] / count[a] for a in ASSETS},
        "decisive_rate": {a: decisive[a] / count[a] for a in ASSETS},
        "tie_rate": ties / SIMULATIONS,
    }


# ------------------------------------------------------------------ SVG charts

def _svg(w: int, h: int, body: list[str], title: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        f'font-family="Inter, Segoe UI, sans-serif" font-size="12">'
        f'<rect width="{w}" height="{h}" fill="#ffffff"/>'
        f'<text x="16" y="24" font-size="15" font-weight="700" fill="#1a1a1a">{title}</text>'
        + "".join(body)
        + "</svg>"
    )


def _nice_ticks(lo: float, hi: float, n: int = 5) -> list[float]:
    span = hi - lo or 1
    raw = span / n
    mag = 10 ** math.floor(math.log10(raw))
    step = min((m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw), default=raw)
    start = math.floor(lo / step) * step
    ticks = []
    v = start
    while v <= hi + step * 0.001:
        ticks.append(round(v, 10))
        v += step
    return ticks


def line_chart(path: Path, title: str, series: dict[str, list[tuple[float, float]]], ylabel: str, xfmt):
    w, h, l, r, t, b = 820, 380, 64, 120, 44, 44
    xs = [x for s in series.values() for x, _ in s]
    ys = [y for s in series.values() for _, y in s]
    x0, x1 = min(xs), max(xs)
    ticks = _nice_ticks(min(ys), max(ys))
    y0, y1 = ticks[0], ticks[-1]
    X = lambda x: l + (x - x0) / (x1 - x0) * (w - l - r)  # noqa: E731
    Y = lambda y: h - b - (y - y0) / (y1 - y0) * (h - t - b)  # noqa: E731
    body = []
    for v in ticks:
        body.append(f'<line x1="{l}" x2="{w - r}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#e6e6e6"/>')
        body.append(f'<text x="{l - 8}" y="{Y(v) + 4:.1f}" text-anchor="end" fill="#666">{v:g}</text>')
    for k in range(6):
        x = x0 + (x1 - x0) * k / 5
        body.append(f'<text x="{X(x):.1f}" y="{h - b + 18}" text-anchor="middle" fill="#666">{xfmt(x)}</text>')
    body.append(f'<text x="16" y="{t - 8}" fill="#666">{ylabel}</text>')
    for i, (name, pts) in enumerate(series.items()):
        c = COLORS[i % len(COLORS)]
        d = "".join(f"{'L' if j else 'M'}{X(x):.1f},{Y(y):.1f}" for j, (x, y) in enumerate(pts))
        body.append(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="1.6"/>')
        ly = t + 14 + i * 20
        body.append(f'<rect x="{w - r + 16}" y="{ly - 9}" width="12" height="12" fill="{c}"/>')
        body.append(f'<text x="{w - r + 34}" y="{ly + 1}" fill="#1a1a1a">{name}</text>')
    path.write_text(_svg(w, h, body, title))


def bar_chart(path: Path, title: str, groups: list[str], series: dict[str, list[float]], ylabel: str, fmt="{:.2f}", colors=None):
    w, h, l, r, t, b = 820, 360, 64, 170, 44, 40
    vals = [v for s in series.values() for v in s if not math.isnan(v)]
    ticks = _nice_ticks(0, max(vals) * 1.08)
    y1 = ticks[-1]
    Y = lambda y: h - b - y / y1 * (h - t - b)  # noqa: E731
    gw = (w - l - r) / len(groups)
    bw = gw * 0.78 / len(series)
    palette = colors or ["#c9c9c9", "#f4b6b6", "#ff8a00", "#4ea8ff", "#3ddc97"]
    body = []
    for v in ticks:
        body.append(f'<line x1="{l}" x2="{w - r}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#e6e6e6"/>')
        body.append(f'<text x="{l - 8}" y="{Y(v) + 4:.1f}" text-anchor="end" fill="#666">{v:g}</text>')
    body.append(f'<text x="16" y="{t - 8}" fill="#666">{ylabel}</text>')
    for gi, g in enumerate(groups):
        gx = l + gi * gw + gw * 0.11
        body.append(f'<text x="{l + gi * gw + gw / 2:.1f}" y="{h - b + 18}" text-anchor="middle" fill="#1a1a1a" font-weight="600">{g}</text>')
        for si, (name, vs) in enumerate(series.items()):
            v = vs[gi]
            if math.isnan(v):
                continue
            x = gx + si * bw
            body.append(f'<rect x="{x:.1f}" y="{Y(v):.1f}" width="{bw - 2:.1f}" height="{Y(0) - Y(v):.1f}" fill="{palette[si % len(palette)]}"/>')
            body.append(f'<text x="{x + (bw - 2) / 2:.1f}" y="{Y(v) - 4:.1f}" text-anchor="middle" font-size="10" fill="#444">{fmt.format(v)}</text>')
    for si, name in enumerate(series):
        ly = t + 14 + si * 20
        body.append(f'<rect x="{w - r + 16}" y="{ly - 9}" width="12" height="12" fill="{palette[si % len(palette)]}"/>')
        body.append(f'<text x="{w - r + 34}" y="{ly + 1}" fill="#1a1a1a">{name}</text>')
    path.write_text(_svg(w, h, body, title))


# ----------------------------------------------------------------------- main

def main():
    offline = "--offline" in sys.argv
    DATA.mkdir(exist_ok=True)
    CHARTS.mkdir(exist_ok=True)
    cg30 = coingecko(30, offline)
    cg1 = coingecko(1, offline)
    cg90 = coingecko(90, offline)
    er = er_samples()

    sig_h = {a: sigma_60s_from_series(cg30[a]) for a in ASSETS}
    sig_5m = {a: sigma_60s_from_series(cg1[a]) for a in ASSETS}
    mar_h = {a: mar_60s_from_series(cg30[a]) for a in ASSETS}
    mar_5m = {a: mar_60s_from_series(cg1[a]) for a in ASSETS}
    mar_90 = {a: mar_60s_from_series(cg90[a]) for a in ASSETS}
    er_moves = er_60s_moves(er) if er else {}
    has_er = bool(er_moves and er_moves["SOL"])
    sig_er = {a: statistics.pstdev(er_moves[a]) for a in ASSETS} if has_er else {}
    mar_er = {a: statistics.fmean(abs(x) for x in er_moves[a]) for a in ASSETS} if has_er else {}
    dead_er = er_dead_rate(er) if er else {}
    daily = {a: statistics.pstdev(log_returns([p for _, p in cg30[a]])) * math.sqrt(24) for a in ASSETS}
    ret30 = {a: cg30[a][-1][1] / cg30[a][0][1] - 1 for a in ASSETS}

    # The same rule (alpha = 1, smallest factor = 1) on every window.
    stability = {
        "30 d por hora": asset_factors(mar_h, 1.0, "min"),
        "90 d por hora": asset_factors(mar_90, 1.0, "min"),
        "1 d cada 5 min": asset_factors(mar_5m, 1.0, "min"),
    }
    if has_er:
        stability["ER 60 s reales"] = asset_factors(mar_er, 1.0, "min")
    median_f = {a: statistics.median(v[a] for v in stability.values()) for a in ASSETS}
    lowest = min(median_f.values())
    median_f = {a: v / lowest for a, v in median_f.items()}
    proposals = {
        "30 d, media geom.=1": asset_factors(mar_h, 1.0, "geomean"),
        "30 d, mínimo=1": stability["30 d por hora"],
        "propuesta: mediana": median_f,
    }
    alt_soft = {a: math.sqrt(median_f[a]) for a in ASSETS}  # alpha = 0.5 variant
    tables = {"actual": {a: list(CURRENT_RARITY_BPS) for a in ASSETS}}
    tables |= {name: power_table(f) for name, f in proposals.items()}
    tables_extra = {"α=0.5 (mediana)": power_table(alt_soft)}

    # Raw price levels the program sees today (last ER sample), else CoinGecko last close.
    if er:
        levels = {a: er[-1][a] for a in ASSETS}
    else:
        levels = {a: round(cg30[a][-1][1] / 10 ** EXPONENTS[i]) for i, a in enumerate(ASSETS)}
    sources = {"hist30": hist_draw(joint_hourly_returns(cg30), levels)}
    windows = er_windows(er) if er else []
    if windows:
        sources["er"] = er_draw(windows)
    sims = {
        src: {name: simulate(table, draw, random.Random(SEED)) for name, table in (tables | tables_extra).items()}
        for src, draw in sources.items()
    }

    # Move resolution: whole bps (old duel.rs) vs hundredths of a bps (now), with
    # the deployed table, on every source plus a quiet-market ER recording.
    quiet = er_samples(QUIET_FILE)
    res_sources = dict(sources)
    quiet_windows = er_windows(quiet) if quiet else []
    if quiet_windows:
        res_sources["er_quiet"] = er_draw(quiet_windows)
    deployed = tables["propuesta: mediana"]
    resolution = {
        src: {
            str(sc): simulate(deployed, draw, random.Random(SEED), sc)
            for sc in (OLD_MOVE_SCALE, MOVE_SCALE)
        }
        for src, draw in res_sources.items()
    }
    # With cbps, does anchoring the table at its minimum still matter? Compare
    # the geometric-mean anchor (powers below x1.00) at the new scale.
    anchor_check = {
        src: {
            name: simulate(tables[name], draw, random.Random(SEED), MOVE_SCALE)["zero_damage_rate"]
            for name in ("30 d, media geom.=1", "30 d, mínimo=1")
        }
        for src, draw in res_sources.items()
        if src != "hist30"
    }
    dead_by_scale = {
        name: {str(sc): er_dead_rate(smp, sc) for sc in (OLD_MOVE_SCALE, MOVE_SCALE)}
        for name, smp in (("er", er), ("er_quiet", quiet))
        if smp
    }
    quiet_moves = er_60s_moves(quiet) if quiet else {}
    mar_quiet = {a: statistics.fmean(abs(x) for x in quiet_moves[a]) for a in ASSETS} if quiet_windows else {}
    factors_quiet = asset_factors(mar_quiet, 1.0, "min") if mar_quiet else {}

    results = {
        "fetched_at": cg30["_fetched_at"],
        "window": {
            "from": min(t for t, _ in cg30["SOL"]),
            "to": max(t for t, _ in cg30["SOL"]),
            "hourly_points": len(cg30["SOL"]),
        },
        "er_samples": len(er),
        "er_window_s": (er[-1]["t"] - er[0]["t"]) if er else 0,
        "return_30d": ret30,
        "sigma_daily": daily,
        "sigma_60s_bps": {
            "hourly_30d": {a: sig_h[a] * 1e4 for a in ASSETS},
            "5min_1d": {a: sig_5m[a] * 1e4 for a in ASSETS},
            "er_1hz": {a: sig_er[a] * 1e4 for a in ASSETS} if sig_er else None,
        },
        "mean_abs_move_60s_bps": {
            "hourly_30d": {a: mar_h[a] * 1e4 for a in ASSETS},
            "hourly_90d": {a: mar_90[a] * 1e4 for a in ASSETS},
            "5min_1d": {a: mar_5m[a] * 1e4 for a in ASSETS},
            "er_1hz": {a: mar_er[a] * 1e4 for a in ASSETS} if mar_er else None,
        },
        "factor_stability": stability,
        "er_dead_rate_common": dead_er,
        "factors": proposals | {"α=0.5 (mediana)": alt_soft},
        "power_bps": tables | tables_extra,
        "er_windows": len(windows),
        "simulation": sims,
        "move_scale": MOVE_SCALE,
        "quiet_samples": len(quiet),
        "quiet_window_s": (quiet[-1]["t"] - quiet[0]["t"]) if quiet else 0,
        "quiet_windows": len(quiet_windows),
        "mean_abs_move_60s_bps_quiet": {a: v * 1e4 for a, v in mar_quiet.items()},
        "factors_quiet": factors_quiet,
        "resolution": resolution,
        "dead_rate_by_scale": dead_by_scale,
        "anchor_check_cbps": anchor_check,
        "levels_raw": levels,
    }
    (DATA / "results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))

    # Charts
    import datetime as dt

    day = lambda t: dt.datetime.fromtimestamp(t, dt.UTC).strftime("%d %b")  # noqa: E731
    line_chart(
        CHARTS / "1_precios_30d.svg",
        "Precio normalizado, últimos 30 días (CoinGecko, por hora; inicio = 100)",
        {a: [(t, p / cg30[a][0][1] * 100) for t, p in cg30[a]] for a in ASSETS},
        "índice",
        day,
    )
    vol_series = {
        "30 d, por hora": [mar_h[a] * 1e4 for a in ASSETS],
        "90 d, por hora": [mar_90[a] * 1e4 for a in ASSETS],
        "1 d, cada 5 min": [mar_5m[a] * 1e4 for a in ASSETS],
    }
    if mar_er:
        vol_series["ER, 60 s reales"] = [mar_er[a] * 1e4 for a in ASSETS]
    bar_chart(
        CHARTS / "2_movimiento_60s.svg",
        "Movimiento absoluto medio en 60 s (bps), según la fuente",
        ASSETS,
        vol_series,
        "|mov.| medio en 60 s (bps)",
        fmt="{:.1f}",
        colors=["#ffb547", "#c98a2e", "#4ea8ff", "#3ddc97"],
    )
    bar_chart(
        CHARTS / "7_estabilidad.svg",
        "Factor por activo (α=1, mínimo=1) calculado con cada ventana de datos",
        ASSETS,
        {k: [v[a] for a in ASSETS] for k, v in stability.items()},
        "factor",
        fmt="{:.2f}",
        colors=["#ffb547", "#c98a2e", "#4ea8ff", "#3ddc97"],
    )
    bar_chart(
        CHARTS / "3_poder_comun.svg",
        "Poder de una carta común por activo (×)",
        ASSETS,
        {name: [tables[name][a][0] / 10_000 for a in ASSETS] for name in tables},
        "multiplicador",
        fmt="{:.2f}",
    )
    src_label = {"hist30": "movimientos de 30 d reescalados", "er": "ventanas reales de 60 s del ER"}
    for src, sim in sims.items():
        bar_chart(
            CHARTS / f"4_dano_medio_{src}.svg",
            f"Daño medio por carta común (pts) · {src_label[src]}",
            ASSETS,
            {name: [sim[name]["mean_abs_damage"][a] for a in ASSETS] for name in tables},
            "pts (bps × poder)",
            fmt="{:.1f}",
        )
        bar_chart(
            CHARTS / f"5_decisiva_{src}.svg",
            f"% de duelos que decide cada carta · {src_label[src]}",
            ASSETS,
            {name: [sim[name]["decisive_rate"][a] * 100 for a in ASSETS] for name in tables},
            "%",
            fmt="{:.0f}",
        )
        bar_chart(
            CHARTS / f"6_dano_cero_{src}.svg",
            f"% de cartas comunes con 0 de daño · {src_label[src]}",
            ASSETS,
            {name: [sim[name]["zero_damage_rate"][a] * 100 for a in ASSETS] for name in tables},
            "%",
            fmt="{:.0f}",
        )

    src_label_res = {"hist30": "30 d reescalados", "er": "ER (25 min, activo)", "er_quiet": "ER (mercado tranquilo)"}
    srcs = list(resolution)
    bar_chart(
        CHARTS / "8_empates_resolucion.svg",
        "% de duelos empatados con la tabla desplegada, según la precisión del movimiento",
        [src_label_res[x] for x in srcs],
        {
            "bps enteros (antes)": [resolution[x][str(OLD_MOVE_SCALE)]["tie_rate"] * 100 for x in srcs],
            "centésimas de bps (ahora)": [resolution[x][str(MOVE_SCALE)]["tie_rate"] * 100 for x in srcs],
        },
        "% empates",
        fmt="{:.1f}",
        colors=["#c98a2e", "#3ddc97"],
    )
    worst = "er_quiet" if "er_quiet" in resolution else srcs[-1]
    bar_chart(
        CHARTS / "9_dano_cero_resolucion.svg",
        f"% de cartas comunes con 0 de daño · {src_label_res[worst]}",
        ASSETS,
        {
            "bps enteros (antes)": [resolution[worst][str(OLD_MOVE_SCALE)]["zero_damage_rate"][a] * 100 for a in ASSETS],
            "centésimas de bps (ahora)": [resolution[worst][str(MOVE_SCALE)]["zero_damage_rate"][a] * 100 for a in ASSETS],
        },
        "%",
        fmt="{:.0f}",
        colors=["#c98a2e", "#3ddc97"],
    )

    # Console summary
    print(f"30 d hourly points: {len(cg30['SOL'])}, ER samples: {len(er)} ({results['er_window_s'] / 60:.1f} min)")
    print("asset  ret30d  σday   σ60(h)  MAR60: 30d   90d   5m    ER   deadER  f(prop)")
    for a in ASSETS:
        print(
            f"{a:5} {ret30[a] * 100:7.1f}% {daily[a] * 100:5.2f}% {sig_h[a] * 1e4:6.2f}"
            f"   {mar_h[a] * 1e4:6.2f} {mar_90[a] * 1e4:5.2f} {mar_5m[a] * 1e4:5.2f} {mar_er.get(a, float('nan')) * 1e4:5.2f}"
            f" {dead_er.get(a, float('nan')) * 100:6.0f}%  {median_f[a]:.2f}"
        )
    for name, st in stability.items():
        print("stability", name, {a: round(v, 2) for a, v in st.items()})
    print("median factors", {a: round(v, 2) for a, v in median_f.items()})
    for name, table in (tables | tables_extra).items():
        print(name, {a: table[a] for a in ASSETS})
    for src, sim in sims.items():
        print(f"--- simulation on {src} ({len(windows) if src == 'er' else 'hourly'} draws)")
        for name, s in sim.items():
            print(
                f"{name:22}",
                "mean|dmg|", {a: round(v, 1) for a, v in s["mean_abs_damage"].items()},
                "decisive%", {a: round(v * 100) for a, v in s["decisive_rate"].items()},
                "zero%", {a: round(v * 100) for a, v in s["zero_damage_rate"].items()},
                "ties", round(s["tie_rate"] * 100, 1),
            )

    print("--- move resolution (deployed table): ties% / zero% per asset")
    for src, by in resolution.items():
        for sc, r in by.items():
            print(f"{src:9} scale {sc:>9}", "ties", round(r["tie_rate"] * 100, 1),
                  "zero%", {a: round(v * 100) for a, v in r["zero_damage_rate"].items()},
                  "decisive%", {a: round(v * 100) for a, v in r["decisive_rate"].items()})
    print("anchor check (cbps) zero%:", {s: {n: {a: round(v * 100) for a, v in z.items()} for n, z in d.items()} for s, d in anchor_check.items()})
    if mar_quiet:
        print("quiet MAR60 bps", {a: round(v * 1e4, 2) for a, v in mar_quiet.items()}, "factors", {a: round(v, 2) for a, v in factors_quiet.items()})


if __name__ == "__main__":
    main()
