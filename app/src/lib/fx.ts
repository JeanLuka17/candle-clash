// Sounds and small visual effects. No libraries and no audio files: every
// sound is synthesized with the Web Audio API, confetti is a handful of DOM
// nodes animated with the Web Animations API. Everything here is best effort:
// a failure is swallowed and never reaches the game flow.
import { useEffect, useRef, useState } from "react";

// ------------------------------------------------------------------ settings
const SOUND_KEY = "candle-clash:sound";

let soundOn = (() => {
  try {
    return localStorage.getItem(SOUND_KEY) === "on"; // off until the player turns it on
  } catch {
    return false;
  }
})();

export const isSoundOn = () => soundOn;

/** Call from a click handler: browsers only start audio after a user gesture. */
export function setSoundOn(on: boolean) {
  soundOn = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* private mode: keep it for this visit */
  }
  if (on) {
    audio();
    blip();
  }
}

export const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// --------------------------------------------------------------------- audio
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

type Tone = {
  f: number; // start frequency (Hz)
  f2?: number; // end frequency (glide)
  at?: number; // start offset (s)
  dur: number; // seconds
  type?: OscillatorType;
  vol?: number;
};

function play(tones: Tone[]) {
  if (!soundOn) return;
  const ac = audio();
  if (!ac) return;
  try {
    const t0 = ac.currentTime + 0.01;
    for (const tn of tones) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      const start = t0 + (tn.at ?? 0);
      const end = start + tn.dur;
      o.type = tn.type ?? "sine";
      o.frequency.setValueAtTime(tn.f, start);
      if (tn.f2) o.frequency.exponentialRampToValueAtTime(tn.f2, end);
      const v = (tn.vol ?? 0.18) * 0.6;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(v, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(ac.destination);
      o.start(start);
      o.stop(end + 0.02);
    }
  } catch {
    /* never let a sound break the game */
  }
}

/** Short noise burst (the pack tearing open). */
function noise(dur: number, vol: number, at = 0) {
  if (!soundOn) return;
  const ac = audio();
  if (!ac) return;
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
    src.connect(f).connect(g).connect(ac.destination);
    src.start(ac.currentTime + 0.01 + at);
  } catch {
    /* ignore */
  }
}

const blip = () => play([{ f: 880, dur: 0.08, type: "triangle", vol: 0.12 }]);

export const sfx = {
  /** The pack bursts open. */
  pack() {
    noise(0.22, 0.22);
    play([{ f: 220, f2: 660, dur: 0.25, type: "triangle", vol: 0.14 }]);
  },
  /** A card turns over: brighter and longer the rarer it is. */
  reveal(rarity: number) {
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
