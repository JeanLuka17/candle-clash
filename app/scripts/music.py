# /// script
# dependencies = ["numpy", "scipy", "pyloudnorm"]
# ///
"""Candle Clash original score. Run `uv run app/scripts/music.py [scene ...]`
with ffmpeg on PATH. All instruments, drums and room responses are synthesized
here, with no samples or network resources used in the render.
"""

from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
import subprocess
import sys

import numpy as np
import pyloudnorm as loudness
from scipy import signal, ndimage

SR = 32000
OUT = Path(__file__).resolve().parents[1] / "public/audio/music"

# Tempo, form, harmony, melodic lines. Eight cells per bar, '-' holds, '.'
# breathes, '/' splits an eighth. C is the instrumental break, R the reprise.
SCORE = {
    # Skyline Relay
    "lobby": (96, "ABR", """
        Dm9 Bb F C Gm Bb Dm9 A7
        Bb C Am Dm9 Gm F Bb A7
    """, """
        F4 - A4 C5 - D5 - A4 | C5 - - A4 G4 - F4 .
        A4 - C5 E5 - C5 A4 - | G4 - - . E4 G4 A4 C5
        D5 - - A4 Bb4 - G4 - | F4 - D4 F4 - A4 C5 -
        A4 - G4 F4 - E4 D4 - | E4 - - . C#4 E4 A4 -
        D5 - C5 A4 - F4 - - | G4 - E4 G4 - B4 C5 -
        E5 - - D5 C5 - A4 - | F5 - E5 D5 - A4 - .
        Bb4 - A4 G4 - D5 - . | C5 - A4 F4 - E4 - .
        D4 F4 A4 C5 D5 - - C5 | C#5 - B4/A4 A4 - - . E4
    """),
    # Glass Archive
    "collection": (80, "ABR", """
        Bb Am Gm C13 F Dm9 Gm C13
        Dm9 Am Bb F Gm Am Bbm C13
    """, """
        . D5 - C5 A4 - F4 - | . E4 G4 A4 - C5 - .
        Bb4 - - A4 G4 - D4 - | . E4 G4 D5 - C5 - .
        A4 - - . G4 A4 C5 - | . F5 - E5 D5 - A4/C5 .
        G4 - D5 - - Bb4 A4 - | G4 - - . E4 . G4 A4
        F4 - A4 C5 - E5 - . | . C5 - A4 - G4 - .
        D5 - - . F5 - C5 A4 | G4 - E4 - . . A4 C5
        Bb4 - - G4 D4 - . F4 | E4 - G4 C5 - A4 - .
        Db5 - - C5 Bb4 - G4 - | E4 - - . D4 E4 G4 .
    """),
    # Lock In
    "select": (120, "ACBR", """
        Em G D A C Am Bs B7
        C D Em Bm C D Am B7
    """, """
        E4 . G4 B4 - . D5 B4 | . G4 - D4 B4 . A4 G4
        F#4 - A4 D5 - . E5 D5 | C#5 . A4 - E4 . E4 F#4
        G4 . B4 C5 - . E5 G5 | E5 - C5 . A4 - G4 E4
        F#4 . B4 E5 - B4 . F#4 | D#4 - F#4 A4 B4 . B3 D#4
        E5 - - D5 C5 - G4 . | A4 - F#4 A4 D5 - . F#5
        G5 - F#5 E5 - B4 G4 - | F#4 - . B4 D5 - . B4
        C5 - G4 E4 - G4 . E5 | D5 . A4 - F#4 . E4 D4
        C4 E4 A4 B4 C5 - A4 - | B4 - . A4 F#4 D#4 - .
    """),
    # Break the Tape
    "battle": (144, "ABCDR", """
        Em C D Bm Em C Am B7
        G D Am Em C Am Bs B7
        Am Em C D G C Am B7
    """, """
        E4 - B4 - - A4 G4 F#4 | G4 - - . E4 G4 B4 D5
        A4 - F#4 D4 - A4 D5 - | F#5 - - D5 B4 - . B3
        E4 - B4 - - D5 E5 F#5 | G5 - - E5 D5 - C5 -
        E5 - C5 A4 - B4 C5 A4 | B4 - - . F#4 D#4 B3 .
        G4 - B4 D5 - - G5 - | F#5 - E5 D5 - A4 - .
        C5 - - B4 A4 - E5 - | B4 - A4 G4 - E4 - .
        G4 - E4 G4 C5 - E5 - | A4 - E4 A4 C5 - B4 A4
        B4 - - F#4 E5 - F#5 - | D#5 - - B4 - . B3 D#4
        A4 - E5 - C5/B4 A4 E4 G4 | B4 - G4 E4 B3 - E4 F#4
        G4 E4 C4 - E4 G4 B4 C5 | D5 - A4 F#4 D4 A4 D5 E5
        G5 - - D5 B4/D5 G5 - F#5 | E5 - C5 G4 - E4 G4 C5
        A4 B4 C5 E5 A5 - G5 E5 | F#5 - D#5 B4 - F#4 D#4 .
    """),
    # Limit Up
    "clutch": (168, "ABCR", """
        C D Em Em C D Bs B7
        Am C Em D C Am Bs B7
    """, """
        E5 - G5 E5 - C5 B4 C5 | D5 - F#5 D5 - B4 A4 D5
        B4 - E5 B4 G4 B4 D5 E5 | F#5 E5 - B4 . G4 A4 B4
        C5 - E5 C5 G4 C5 E5 G5 | F#5 - D5 A4 F#4 A4 D5 F#5
        B4 - E5 F#5 - E5 B4 A4 | D#5 - - B4 F#4 D#4 B3 D#4
        E4 A4 C5 E5 - . D5 E5 | G5 - E5 D5 C5 - B4 C5
        B4 E5 G5 E5 - B4 G4 E4 | F#4 D4 A4 D5 - A4 . F#4
        G4 C5 E5 G5 - E5 C5 G4 | A4 C5 E5 A5 - E5 C5 A4
        B4 - F#5 E5 - F#5 E5 B4 | D#5 - B4 A4 F#4 - B3 .
    """),
    # Black Cathedral
    "boss": (128, "ACBR", """
        E5 F Dm9 E5 C F E5 E5
        Am F G E7 Am Dm9 F E7
    """, """
        E4 - - F4 - E4 B3 - | C4 - - . A3 C4 F4 A4
        D5 - - C5 A4 - F4 - | G#4 - - - . E4 F4 E4
        G4 - C5 B4 - G4 E4 - | A4 - C5 F5 - E5 C5 -
        B4 - - G#4 - F4 E4 - | . B3 E4 F4 G#4 - F4 .
        A4 - E5 - - D5 C5 B4 | C5 - - A4 F4 - - .
        D5 - - B4 G4 - A4 B4 | G#4 - E4 F4 - G#4 B4 -
        C5 - A4 C5 E5 - - A4 | F5 - - E5 D5 - A4 -
        C5 - A4 F4 - C4 F4 A4 | G#4 - - F4 E4 - . B3
    """),
    # Bell at the Summit
    "win": (128, "A", "C F G C Am F G C", """
        C4 E4 G4 - C5 - - G4 | A4 - C5 F5 - E5 D5 C5
        B4 - G4 B4 D5 - G5 - | E5 - - - . G4 C5 E5
        A5 - E5 C5 - A4 B4 C5 | F5 - E5 D5 C5 - A4 -
        B4 D5 G5 - D5 G5 B5 - | C6 - - - - - - -
    """),
    # Blue Close
    "lose": (88, "A", "Cm Ab Eb Bb7 Fm Ab G7 Cm", """
        G4 - Eb4 D4 C4 - - . | . C4 Eb4 G4 - F4 Eb4 -
        Bb3 - - . G4 - F4 - | D4 - - . Bb3 D4 F4 -
        Ab4 - G4 F4 - C4 - . | Eb4 - - C4 Bb3 - Ab3 -
        B3 - D4 G4 - F4 D4 - | C4 - - - - - - -
    """),
}

# Bass plus close, voice-led upper voicings.
CHORDS = {
    "Dm9": (38, 53, 57, 60, 64), "Bb": (34, 53, 57, 60, 62),
    "F": (29, 53, 57, 60, 64), "C": (36, 52, 55, 60, 62),
    "Gm": (31, 53, 57, 58, 62), "A7": (33, 52, 55, 57, 61),
    "Am": (33, 52, 55, 57, 60), "C13": (36, 52, 57, 58, 62),
    "Bbm": (34, 53, 55, 58, 61), "Em": (28, 52, 55, 59, 62),
    "G": (31, 50, 55, 59, 62), "D": (38, 54, 57, 62, 64),
    "A": (33, 52, 57, 59, 61), "Bs": (35, 54, 57, 59, 64),
    "B7": (35, 51, 54, 57, 59), "Bm": (35, 54, 57, 59, 62),
    "E5": (28, 52, 59, 64, 71), "E7": (28, 52, 56, 59, 62),
    "Cm": (36, 51, 55, 60, 62), "Ab": (32, 51, 55, 60, 63),
    "Eb": (39, 51, 55, 58, 62), "Bb7": (34, 53, 56, 58, 62),
    "Fm": (29, 53, 56, 60, 63), "G7": (31, 53, 55, 59, 62),
}


def wave(phase):
    return np.sin(2 * np.pi * phase)


def filt(x, cutoff, kind="lowpass", order=2):
    return signal.sosfilt(signal.butter(order, cutoff, kind, fs=SR, output="sos"), x, axis=0)


def time(seconds):
    return np.arange(round(seconds * SR)) / SR


def noise(t, low, high):
    return filt(rng.normal(size=len(t)), (low, high), "bandpass")


def env(t, attack, length, release):
    return np.interp(t, [0, attack, max(attack, length), length + release], [0, 1, 1, 0])


def saw(p):
    # Exponentially tapered harmonics instead of a hard discontinuity.
    return np.arctan2(.89 * wave(p), 1 + .89 * wave(p + .25))


def guitar(t, p, muted):
    # Three picked strings, slight intonation differences, two saturation
    # stages and a resonant cabinet. Muting damps the bridge harmonics first.
    pick = noise(t, 1200, 7000) * np.exp(-90*t)
    strings = 0
    for i, ratio in enumerate([1, 1.501, 2.003]):
        x = np.maximum(0, p - i*.177) * ratio
        x += .09 * (1 - np.exp(-60*t)) + .011 * wave(4*t)
        strings += (wave(x) + .39*saw(2*x+.04) * np.exp(-t*(18 if muted else 2.6))) / (i+1)**.6
    pre = np.tanh((strings + .52*pick) * 2.6 * np.exp(-t*(9 if muted else .7)))
    amp = np.tanh(2.3 * filt(pre, 115, "highpass") + .16)
    cab = filt(amp, (105, 4200), "bandpass", 3)
    return (cab + .68*filt(cab, (900, 2050), "bandpass")) * np.exp(-t*(5 if muted else .27))


@lru_cache(maxsize=384)
def instrument(kind, pitch, length):
    attack, release = {
        "pad": (.15, .42), "choir": (.21, .54), "bass": (.003, .039),
        "keys": (.004, .42), "glass": (.003, .55), "pluck": (.003, .09),
        "guitar": (.002, .056), "mute": (.001, .029), "horn": (.038, .15),
        "lead": (.015, .12), "solo": (.009, .088),
    }[kind]
    t = time(length + release)
    p = t * (440 * 2 ** ((pitch - 69) / 12))
    if kind == "pad":
        x = .5*saw(.995*p + .09*wave(.6*t)) + .47*saw(1.004*p+.21) + .38*wave(p)
        x = filt(x, 1340)
    elif kind == "choir":
        s = saw(p + .02*wave(t*5)) + saw(1.007*p+.2) + .5*saw(.992*p)
        x = .44*s + 1.35*filt(s, (535, 810), "bandpass") + 1.5*filt(s, (1050, 1350), "bandpass")
    elif kind == "bass":
        p += .05 * (1 - np.exp(-85*t))
        growl = filt(saw(p) + .68*saw(p*2.008), 580)
        x = np.tanh(.58*wave(p) + .72*growl + .38*saw(2*p)*np.exp(-17*t))
    elif kind in ("keys", "glass", "pluck"):
        mod = wave((3.006 if kind == "glass" else 1.999)*p) * np.exp(-6*t)
        x = wave(p + (.19 if kind == "glass" else .09)*mod) + .19*wave(p*2.004)
        if kind == "pluck":
            x += .65*saw(p*1.005)*np.exp(-11*t)
        x *= np.exp(-t*{"keys": 1.7, "glass": 2.5, "pluck": 9}[kind])
    elif kind in ("guitar", "mute"):
        x = guitar(t, p, kind == "mute")
    else:
        # Delayed vibrato, a small scoop into sustained notes and three reeds.
        p += .055*wave(5.3*t)*np.minimum(1, t*2.2) + .18*np.exp(-41*t)
        x = .48*saw(p*.996) + .42*saw(p*1.005+.09) + .55*wave(p)
        if kind == "solo":
            x = np.tanh(1.65*x + .3*saw(2*p))
        if kind == "horn":
            x += .42*saw(.5*p) + .19*saw(2*p)
        x = filt(x, {"horn": 2600, "lead": 1850, "solo": 3400}[kind])
    return (x * env(t, attack, length, release)).astype("f")


@lru_cache(None)
def drum(kind):
    t = time({"kick": .4, "snare": .43, "hat": .12, "open": .44,
              "crash": 1.95, "rise": 1.45}.get(kind, .59))
    if kind == "kick":
        p = 48*t + 2.3*(1-np.exp(-44*t)) + .94*(1-np.exp(-235*t))
        x = np.tanh(1.75*wave(p)*np.exp(-10*t)) + .45*noise(t, 1400, 6000)*np.exp(-235*t)
    elif kind == "snare":
        body = wave(182*t+.51*(1-np.exp(-70*t))) + .47*wave(332*t)
        snap = sum(np.exp(-95*(t-d))*(t>=d) for d in [0, .009, .019, .026])
        x = .85*body*np.exp(-24*t) + noise(t, 940, 9800)*(.37*snap + .58*np.exp(-11*t))
        x = np.tanh(1.55*x)
    elif kind.startswith("tom"):
        p = int(kind[3:])*t + .95*(1-np.exp(-40*t))
        x = (wave(p) + .26*wave(1.59*p))*np.exp(-8*t) + .5*noise(t, 500, 4500)*np.exp(-54*t)
    else:
        shimmer = sum(wave(t*f + .25*wave(t*f*1.414)) for f in [3797, 4541, 5585, 7031])
        x = noise(t, 5900, 13900) + .11*shimmer
        if kind in ("crash", "rise"):
            x += .45*noise(t, 1850, 5800)
        x *= np.exp(-t*{"hat": 49, "open": 10, "crash": 2.85, "rise": 2.3}[kind])
        if kind == "rise":
            x = x[::-1]
    return x * env(t, .0007, t[-1]-.015, .015)


def note(token):
    return 12*(1+int(token[-1])) + "C D EF G A B".index(token[0]) + ("#" in token) - ("b" in token)


def melody(bar):
    cells = bar.split()
    assert len(cells) == 8, bar
    steps = [s for c in cells for s in (c.split("/") if "/" in c else [c, "-"])]
    for pos, s in enumerate(steps):
        if s not in ("-", "."):
            end = pos+1
            while end < 16 and steps[end] == "-":
                end += 1
            yield pos, note(s), end-pos


def write_score(name):
    bpm, form, harmony, lines = SCORE[name]
    chords = harmony.split()
    phrases = lines.strip().replace("\n", "|").split("|")
    bars = 8 * len(form)
    loop = len(form) > 1
    rock = name in ("battle", "boss", "clutch")
    soft = name in ("collection", "lose")
    duration = round(bars * 240 / bpm, 2)
    step = duration / (16*bars)
    frames = round((duration + (0 if loop else 3)) * SR)
    drums, bass, bed, echo, axes = np.zeros((5, frames, 2), dtype="f")
    pump = np.ones(frames, dtype="f")
    dip = np.interp(time(.22), [0, .009, .048, .22], [1, .32, .41, 1])

    def put(bus, pos, data, volume, pan=0, delay=0):
        i = round((pos*step + delay)*SR) % frames
        v = volume * np.sqrt([1-pan, 1+pan])
        m = min(frames-i, len(data))
        bus[i:i+m] += data[:m, None]*v
        if loop and m < len(data):
            bus[:len(data)-m] += data[m:, None]*v

    for bar in range(bars):
        section, j = form[bar//8], bar%8
        index = j + {"B": 8, "D": 16}.get(section, 0)
        root, *upper = CHORDS[chords[index]]
        last = not loop and bar == bars-1
        sparse = section == "C" and j < 4
        fill = j in (3, 7) and loop or (not loop and j == 6)

        def at(s):
            return bar*16 + s + (.18 if name == "collection" and s%2 else 0)

        def play(bus, kind, s, pitch, length, amp, pan=0, delay=0):
            put(bus, at(s), instrument(kind, pitch, round(step*length, 4)), amp, pan, delay)

        def hit(kind, s, amp, pan=0):
            put(drums, at(s), drum(kind), amp, pan)

        # Backbeat and push/pull. All grids are in sixteenths.
        kicks = {
            "lobby": [0, 6, 8, 14] if j%2 else [0, 4, 8, 12],
            "collection": [0, 7, 10] if j%2 else [0, 6, 9, 14],
            "select": [0, 3, 6, 10, 12] if j%2 else [0, 4, 8, 12],
            "battle": [0, 2, 7, 8, 11, 14] if j%2 else [0, 3, 6, 8, 10],
            "clutch": [0, 2, 3, 6, 8, 10, 11, 14, 15],
            "boss": [0, 1, 6, 10, 13] if j%2 else [0, 3, 6, 7, 10, 12, 14],
            "win": [0, 6, 8, 11, 14], "lose": [0, 10],
        }[name]
        snares = [8] if sparse or name in ("lose", "boss") and section != "R" else [4, 12]
        if sparse:
            kicks = [0, 6, 10] if rock else [0]
        if last:
            kicks, snares = [0], []
        for s in kicks:
            if fill and s > 10:
                continue
            hit("kick", s, (.58 if soft else .91) * (1 if s%2 == 0 else .8))
            start = round(at(s)*step*SR)
            m = min(len(dip), frames-start)
            pump[start:start+m] = np.minimum(pump[start:start+m], dip[:m])
        for s in snares:
            if not fill or s < 12:
                hit("snare", s, .39 if soft else .89 if rock else .71)
        if not last and not sparse and name != "lose":
            for s in range(0, 12 if fill else 16, 2):
                opened = (s == 14 or (s == 6 and section == "R")) and not soft
                hit("open" if opened else "hat", s, (.093 if soft else .15) * (1 if s%4 else .65), .29)
                if (section == "R" or name == "collection") and s%4:
                    hit("hat", s+1, .048, -.4)
            if j%2:
                hit("snare", 7, .12, -.16)
        if fill:
            for k, kind in enumerate(["snare", "tom169", "tom131", "tom95"]):
                hit(kind, 12+k, (.32 if soft else .69) * (.74 if k == 1 else 1), .3-.22*k)
        if j == 0 or last or rock and j == 4:
            hit("crash", 0, .091 if soft else .235, .37 if j else -.35)
            if loop:
                put(bed, at(0), drum("rise"), .116, .42, -1.45)

        # Sustained upper voices plus a second, syncopated keyboard on the offbeats.
        for i, pitch in enumerate(upper):
            pan = [-.45, .56, .29, -.62][i]
            play(bed, "choir" if name == "boss" else "pad", 0, pitch, 15.7, .083 if rock else .117, pan)
            if soft or name == "select" or sparse:
                for s in ([0] if last else [0, 6, 11] if j%2 else [0, 7]):
                    play(bed, "keys", s, pitch+12, 8 if soft else 3, .116, -pan, i*.008)
            if name == "win":
                play(bed, "horn", 0, pitch, 15 if last else 6, .142, pan)

        if last or name == "lose" or sparse and not rock:
            bassline = [(0, 0, 15)]
        elif name == "collection":
            bassline = [(0, 0, 5), (6, 7, 2), (9, 12, 3), (14, 7, 1.6)]
        else:
            bassline = [(s, 12 if s in (6, 14) and not rock else 0, 1.76) for s in range(0, 16, 2)]
        for s, shift, length in bassline:
            play(bass, "bass", s, root+shift, length, .365 if shift == 0 else .28)

        # Double-tracked power chords alternate with palm-muted pedal strokes.
        if rock:
            grid = {
                "battle": [0, 3, 6, 8, 10, 14] if not j%2 else [0, 2, 6, 7, 8, 11, 14],
                "clutch": [0, 2, 3, 6, 8, 10, 11, 14],
                "boss": [0, 3, 6, 7, 10, 12, 14] if not j%2 else [0, 1, 6, 10, 13],
            }[name]
            if section == "B":
                grid = [0, 6, 8, 11, 14]
            if sparse:
                grid = [0, 6, 10]
            for s, end in zip(grid, grid[1:]+[16]):
                if fill and s >= 12:
                    continue
                muted = s not in (0, 6, 11) and (section != "B" or s == 14)
                span = min(1.28, end-s-.14) if muted else end-s-.1
                for side in [-1, 1]:
                    play(axes, "mute" if muted else "guitar", s, root+12+side*.054,
                         span, .241 if muted else .206, .89*side, .008+side*.005)

        if loop and (not soft or section != "A") and not sparse:
            order = [0, 2, 1, 3, 2, 3, 1, 2] if j%2 else [0, 1, 3, 2, 1, 2, 0, 3]
            for k, s in enumerate(range(0, 16, 1 if name == "clutch" or section == "C" else 2)):
                pitch = upper[order[k%8]] + (12 if k%4 != 0 else 0)
                play(echo, "pluck", s, pitch, 1.38, .156 if section == "C" else .097, .48*(-1)**k)

        voice = {"collection": "glass", "win": "horn", "lose": "keys",
                 "boss": "horn", "battle": "solo", "clutch": "solo"}.get(name, "lead")
        for s, pitch, span in melody(phrases[index]):
            if section == "C" and j%2 == 0:
                continue
            if section == "C":
                pitch -= 12
            amp = .27 if not rock else .325
            play(echo, voice, s, pitch, span*.92, amp if s%4 == 0 else amp*.91, .04)
            if section == "R" or name in ("win", "lose"):
                play(echo, "horn" if name == "win" else "keys", s, pitch-12, span*.88, .166, -.19)
                if span >= 3:
                    third = max(p+shift for p in upper for shift in [-12, 0, 12, 24] if p+shift <= pitch-3)
                    play(bed, "lead", s, third, span*.81, .093, .26)

    # Circular processing: print tails into the head of the score. The final
    # cadences have three seconds of decay instead and never wrap around.
    def shift(x, n):
        y = np.roll(x, n, axis=0)
        if not loop:
            y[:n] = 0
        return y

    def eq(x, cutoff, kind="lowpass"):
        return filt(np.vstack((x[-SR:], x)), cutoff, kind)[SR:].astype("f")

    drums = eq(drums, 9400)
    delayed = eq(echo, 3100)
    for n, level in [(3, .24), (6, .135), (9, .065)]:
        echo += level * shift(delayed[:, ::-1] if n != 6 else delayed, round(step*n*SR))
    room = eq(.34*bed + .45*echo + .19*drums + .13*axes, 240, "highpass")
    for channel in range(2):
        t = time(1.86 if soft else 1.38)
        ir = noise(t, 320, 5800)*np.exp(-t*6/t[-1])*(t>.026)
        ir /= np.linalg.norm(ir)
        ir[round((.041+channel*.016)*SR)] += .38
        wet = signal.oaconvolve(room[:, channel], ir.astype("f"))
        room[:, channel] = wet[:frames]
        if loop:
            room[:len(wet)-frames, channel] += wet[frames:]
    music = bass*pump[:, None] + (bed+axes)*(.68+.32*pump[:, None]) + echo + room
    mix = eq(music + drums, 32, "highpass")
    if not loop:
        mix[-SR:] *= np.linspace(1, 0, SR)[:, None]
    # Linked peak control, short look-ahead and a soft knee before encoding.
    peaks = ndimage.maximum_filter1d(np.abs(mix).max(axis=1), SR//10, mode="wrap")
    level = ndimage.uniform_filter1d(np.maximum(peaks/1.24, 1), SR//25, mode="wrap")
    mix = np.tanh(mix / level[:, None] * .96)
    meter = loudness.Meter(SR)
    mix *= min(10**((-14.5-meter.integrated_loudness(mix))/20), .81/np.abs(mix).max())
    return mix, loop


def render(name):
    global rng
    rng = np.random.default_rng(999 + list(SCORE).index(name))
    drum.cache_clear()
    instrument.cache_clear()
    mix, loop = write_score(name)
    handle = SR//10 if loop else 0
    audio = np.pad(mix, ((handle, handle), (0, 0)), mode="wrap")
    path = OUT / f"{name}.mp3"
    ffmpeg = ["ffmpeg", "-hide_banner", "-loglevel", "error"]
    raw = ["-f", "f32le", "-ar", str(SR), "-ac", "2"]
    subprocess.run(ffmpeg + raw + ["-i", "-", "-c:a", "libmp3lame", "-b:a", "112k", "-y", path],
                   input=audio.astype("<f").tobytes(), check=True)
    data = subprocess.check_output(ffmpeg + ["-i", path] + raw + ["-"])
    decoded = np.frombuffer(data, "<f").reshape(-1, 2)
    assert decoded.shape == audio.shape
    track = decoded[handle:handle+len(mix)]
    peak = np.max(np.abs(signal.resample_poly(track, 4, 1, axis=0)))
    lufs = loudness.Meter(SR).integrated_loudness(track)
    edge = np.abs(track[0]-track[-1]).max()
    print(f"{name:11} {len(mix)/SR:6.2f}s {path.stat().st_size:7} bytes  {lufs:.1f} LUFS  "
          f"{20*np.log10(peak):.1f} dBTP   seam delta {edge:.4f}", flush=True)
    assert peak < 1 and -17 < lufs < -13 and edge < .06


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=3) as pool:
        list(pool.map(render, sys.argv[1:] or SCORE))
