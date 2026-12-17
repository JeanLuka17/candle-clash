// Web Audio, local CC0 samples (see public/audio/LICENSE.txt) and DOM effects.
// Audio is optional: an unavailable device or sample must never interrupt play.
import { useEffect, useRef, useState } from "react";

// ------------------------------------------------------------------ settings
const SOUND_KEY = "candle-clash:sound";
const MUSIC_KEY = "candle-clash:music";

function enabled(key: string) {
  try {
    return localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

function save(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "on" : "off");
  } catch {
    /* private mode: keep it for this visit */
  }
  syncAudio();
}

let soundOn = enabled(SOUND_KEY);
let musicOn = enabled(MUSIC_KEY);
let scene: "lobby" | "battle" = "lobby";

export const isSoundOn = () => soundOn;
export const isMusicOn = () => musicOn;

export function setSoundOn(on: boolean) {
  soundOn = on;
  save(SOUND_KEY, on);
  if (on) blip();
}

export function setMusicOn(on: boolean) {
  musicOn = on;
  save(MUSIC_KEY, on);
}

export function setMusicScene(next: "lobby" | "battle") {
  scene = next;
}

export const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// --------------------------------------------------------------------- audio
let ctx: AudioContext | undefined;
let effects: GainNode | undefined;
let music: ReturnType<typeof createMusic> | undefined;
let unlocked = false;

if (typeof document !== "undefined") {
  // Capture before React handlers, including the very first click on a toggle.
  const unlock = (event: Event) => {
    if (!event.isTrusted || document.hidden) return;
    unlocked = true;
    if ((musicOn || soundOn) && ctx?.state !== "running") syncAudio();
  };
  for (const event of ["pointerdown", "pointerup", "keydown", "click"]) {
    document.addEventListener(event, unlock, true);
  }
  document.addEventListener("visibilitychange", syncAudio);
}

function syncAudio() {
  if (!unlocked) return;
  try {
    const active = !document.hidden && (soundOn || musicOn);
    if (!ctx) {
      if (!active) return;
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      ctx = new C();
    }
    // Discard pending one-shots; keep the sequencer's position during suspension.
    if (!soundOn || document.hidden) {
      effects?.disconnect();
      effects = undefined;
    }
    if (!musicOn || document.hidden) music?.pause();
    if (!musicOn) {
      music?.stop();
      music = undefined;
    }
    if (!active) {
      void ctx.suspend().catch(() => {});
      return;
    }
    void ctx.resume().catch(() => {});
    if (soundOn && !effects) {
      effects = ctx.createGain();
      effects.connect(ctx.destination);
      loadSamples(ctx);
    }
    if (musicOn) {
      music ??= createMusic(ctx);
      music.start();
    }
  } catch {
    /* audio unavailable */
  }
}

const impacts = ["sol", "btc", "eth", "bonk", "pepe"] as const;
const samples = ["tap", "deal", "pack", "reveal", ...impacts] as const;
type Sample = (typeof samples)[number];
const buffers = new Map<Sample, AudioBuffer>();

function loadSamples(ac: AudioContext) {
  for (const name of samples) {
    if (buffers.has(name)) continue;
    fetch(`/audio/${name}.wav`)
      .then((r) => r.arrayBuffer())
      .then((data) => ac.decodeAudioData(data))
      .then((buffer) => buffers.set(name, buffer))
      .catch(() => {}); // synth fallback, retry on the next enable
  }
}

/** Never wait for a download to play a time-sensitive cue. */
function sample(name: Sample, volume: number) {
  const buffer = buffers.get(name);
  if (!effects || !ctx || !buffer) return false;
  try {
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    gain.gain.value = volume;
    src.connect(gain).connect(effects);
    src.start();
    return true;
  } catch {
    return false;
  }
}

type Tone = {
  f: number; // start frequency (Hz)
  f2?: number; // end frequency (glide)
  at?: number; // start offset (s)
  dur: number; // seconds
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  hold?: number;
};

function tone(out: AudioNode, t0: number, tn: Tone) {
  const ac = out.context;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const start = t0 + (tn.at ?? 0);
  const end = start + tn.dur;
  o.type = tn.type ?? "sine";
  o.frequency.setValueAtTime(tn.f, start);
  if (tn.f2) o.frequency.exponentialRampToValueAtTime(tn.f2, end);
  const v = (tn.vol ?? 0.18) * 0.6;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(v, start + (tn.attack ?? 0.012));
  if (tn.hold) g.gain.setValueAtTime(v, start + tn.hold);
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  o.connect(g).connect(out);
  o.start(start);
  o.stop(end + 0.02);
}

function play(tones: Tone[]) {
  if (!effects) return;
  try {
    const t0 = effects.context.currentTime + 0.01;
    for (const tn of tones) tone(effects, t0, tn);
  } catch {
    /* never let a sound break the game */
  }
}

/** Short noise burst (the pack tearing open). */
function noise(dur: number, vol: number) {
  if (!effects) return;
  const ac = effects.context;
  try {
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    f.type = "highpass";
    f.frequency.value = 1800;
    g.gain.value = vol * 0.6;
    src.buffer = buf;
    src.connect(f).connect(g).connect(effects);
    src.start(ac.currentTime + 0.01);
  } catch {
    /* ignore */
  }
}

const blip = () => play([{ f: 880, dur: 0.08, type: "triangle", vol: 0.12 }]);

export const sfx = {
  tap() {
    if (!sample("tap", 0.18)) blip();
  },
  deal() {
    if (!sample("deal", 0.3)) noise(0.09, 0.12);
  },
  impact(asset: number) {
    const hit = sample(impacts[asset] ?? "bonk", 0.36);
    const f = [165, 98, 196, 131, 147][asset] ?? 131;
    play([{ f, f2: 44, dur: 0.23, attack: 0.003, vol: hit ? 0.15 : 0.28 }]);
  },
  /** The pack bursts open. */
  pack() {
    if (!sample("pack", 0.38)) noise(0.22, 0.22);
    play([{ f: 220, f2: 660, dur: 0.25, type: "triangle", vol: 0.14 }]);
  },
  /** A card turns over: brighter and longer the rarer it is. */
  reveal(rarity: number) {
    sample("reveal", 0.24);
    const base = [523, 659, 784, 988][rarity] ?? 523; // C5 E5 G5 B5
    const tones: Tone[] = [{ f: base, dur: 0.14, type: "triangle", vol: 0.14 }];
    if (rarity >= 1) tones.push({ f: base * 1.5, at: 0.07, dur: 0.18, type: "sine", vol: 0.1 });
    if (rarity >= 2) tones.push({ f: base * 2, at: 0.14, dur: 0.26, type: "sine", vol: 0.1 });
    if (rarity >= 3)
      for (let i = 0; i < 5; i++) tones.push({ f: base * 2 * (1 + i * 0.25), at: 0.22 + i * 0.06, dur: 0.2, vol: 0.06 });
    play(tones);
  },
  /** Last seconds of a duel. */
  tick(last = false) {
    play([{ f: last ? 1320 : 990, dur: 0.05, type: "square", vol: 0.05 }]);
  },
  win() {
    play([
      { f: 523, dur: 0.14, type: "triangle" },
      { f: 659, at: 0.12, dur: 0.14, type: "triangle" },
      { f: 784, at: 0.24, dur: 0.14, type: "triangle" },
      { f: 1047, at: 0.36, dur: 0.4, type: "triangle", vol: 0.2 },
    ]);
  },
  lose() {
    play([
      { f: 392, dur: 0.2, type: "sawtooth", vol: 0.07 },
      { f: 330, at: 0.18, dur: 0.2, type: "sawtooth", vol: 0.07 },
      { f: 262, f2: 196, at: 0.36, dur: 0.45, type: "sawtooth", vol: 0.07 },
    ]);
  },
};

// -------------------------------------------------------------------- music

// Bass + four close voices: Am9, Fmaj9, Cmaj9, G6/9. One bar per chord.
const chords = [
  [45, 60, 64, 67, 71],
  [41, 60, 64, 67, 69],
  [36, 59, 62, 64, 67],
  [43, 57, 62, 64, 71],
];
const arpeggio = [1, 3, 2, 4, 2, 1, 3, 2];
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function createMusic(ac: AudioContext) {
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 780;
  filter.connect(ac.destination);
  const left = ac.createStereoPanner();
  const right = ac.createStereoPanner();
  left.pan.value = -0.45;
  right.pan.value = 0.45;
  left.connect(filter);
  right.connect(filter);
  let step = 0;
  let next = ac.currentTime + 0.03;
  let timer: number | undefined;

  function eighthNote(t: number) {
    const battle = scene === "battle";
    const length = 30 / (battle ? 112 : 84);
    const chord = chords[Math.floor(step / 8) % chords.length];
    const beat = step % 8;
    const bass = hz(chord[0] - 12);
    if (beat === 0) {
      // Slightly detuned layers give the pad a slow shimmer.
      for (const note of chord.slice(1)) {
        const pad = { f: hz(note), dur: length * 11, attack: 0.45, hold: length * 6 };
        tone(left, t, { ...pad, type: "triangle", vol: 0.029 });
        tone(right, t, { ...pad, f: pad.f * 1.004, type: "sawtooth", vol: 0.019 });
      }
    }
    filter.frequency.setTargetAtTime(battle ? 1850 : 780, t, 0.3);
    if (battle || beat % 4 === 0) {
      const f = beat === 3 || beat === 7 ? bass * 2 : bass;
      tone(filter, t, { f, type: "triangle", dur: length * (battle ? 1.7 : 5), hold: 0.08, vol: 0.092 });
    }
    if (battle && beat % 2 === 0) {
      tone(filter, t, { f: 142, f2: 38, attack: 0.003, dur: 0.26, vol: 0.15 });
    }
    if (battle || beat === 1 || beat === 4 || beat === 6) {
      const f = hz(chord[arpeggio[beat]] + (step % 16 === 14 ? 12 : 0));
      tone(right, t, { f, type: "triangle", dur: 0.68, vol: 0.056 });
      tone(left, t, { f, at: length * 1.5, dur: 0.8, vol: 0.018 });
    }
    step++;
    return length;
  }

  // Schedule on the audio clock. A stalled tab skips the backlog instead of
  // firing missed notes together; a scene change takes effect on the next step.
  function schedule() {
    timer = undefined;
    try {
      next = Math.max(next, ac.currentTime + 0.01);
      if (next <= ac.currentTime + 0.13) next += eighthNote(next);
      timer = window.setTimeout(schedule, Math.max(0, (next - ac.currentTime - 0.12) * 1000));
    } catch {
      /* device unavailable */
    }
  }

  return {
    start() {
      if (timer === undefined) schedule();
    },
    pause() {
      window.clearTimeout(timer);
      timer = undefined;
    },
    stop() {
      filter.disconnect();
    },
  };
}

// ------------------------------------------------------------------ visuals

/** Brief confetti burst from the top of the screen. Skipped with reduced motion. */
export function confetti(n = 70) {
  if (reducedMotion() || typeof document === "undefined") return;
  try {
    const box = document.createElement("div");
    box.className = "confetti";
    box.setAttribute("aria-hidden", "true");
    document.body.appendChild(box);
    const colors = ["#ffb547", "#3ddc97", "#4ea8ff", "#b57bff", "#ff5c6c", "#ffcf4a"];
    const w = window.innerWidth;
    let longest = 0;
    for (let i = 0; i < n; i++) {
      const p = document.createElement("span");
      p.style.background = colors[i % colors.length];
      p.style.left = `${Math.random() * w}px`;
      box.appendChild(p);
      const dur = 1100 + Math.random() * 900;
      const delay = Math.random() * 200;
      longest = Math.max(longest, dur + delay);
      p.animate(
        [
          { transform: `translate(0, -20px) rotate(0deg)`, opacity: 1 },
          {
            transform: `translate(${(Math.random() - 0.5) * 160}px, ${window.innerHeight * (0.6 + Math.random() * 0.4)}px) rotate(${Math.random() * 720}deg)`,
            opacity: 0,
          },
        ],
        { duration: dur, delay, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" },
      );
    }
    setTimeout(() => box.remove(), longest + 100);
  } catch {
    /* ignore */
  }
}

/** Shakes an element a little. Skipped with reduced motion. */
export function shake(el: Element | null) {
  if (!el || reducedMotion()) return;
  try {
    el.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(5px)" },
        { transform: "translateX(-3px)" },
        { transform: "translateX(2px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 420, easing: "ease-out" },
    );
  } catch {
    /* ignore */
  }
}

/**
 * Animated count from the value shown to `target`. When `fromZeroKey` changes
 * to a new non-null value, the count restarts from 0 (a win counting up).
 * With reduced motion it jumps straight to the target.
 */
export function useCountUp(target: number, ms = 700, fromZeroKey: string | null = null): number {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const restart = fromZeroKey !== null && fromZeroKey !== lastKey.current;
    lastKey.current = fromZeroKey;
    const start = restart ? 0 : shownRef.current;
    if (start === target || reducedMotion()) {
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(start + (target - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, fromZeroKey]);
  return shown;
}
