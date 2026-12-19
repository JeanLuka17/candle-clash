// Web Audio, local CC0 samples (see public/audio/LICENSE.txt) and DOM effects.
// Audio is optional: an unavailable device or sample must never interrupt play.
import { useEffect, useRef, useState } from "react";
import { COMBO } from "./moves";
import { createSoundtrack } from "./soundtrack";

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
let musicVolume = 1;
let musicArena = 0;
type MusicScene = "lobby" | "collection" | "select" | "battle" | "clutch" | "boss" | "win" | "lose";
let scene: MusicScene = "lobby";
let arenaScene: MusicScene | undefined;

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

export function setMusicScene(next: MusicScene) {
  if (scene === next) return;
  scene = next;
  if (!arenaScene) music?.scene(scene, musicArena);
}

// The duel temporarily takes precedence over the route, even if React runs
// the parent route effect after the child arena effect.
export function setArenaMusicScene(next?: MusicScene) {
  const previous = arenaScene ?? scene;
  arenaScene = next;
  if (previous !== (arenaScene ?? scene)) music?.scene(arenaScene ?? scene, musicArena);
}

export function setMusicArena(arena: number) {
  const next = Number.isInteger(arena) && arena >= 0 && arena < 6 ? arena : 0;
  if (musicArena === next) return;
  musicArena = next;
  music?.scene(arenaScene ?? scene, musicArena);
}

export function setMusicVolume(value: number) {
  if (!Number.isFinite(value)) return;
  const muted = musicVolume === 0;
  musicVolume = Math.max(0, Math.min(1, value));
  music?.setVolume(musicVolume);
  if (muted !== (musicVolume === 0)) syncAudio();
}

export const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// --------------------------------------------------------------------- audio
let ctx: AudioContext | undefined;
let effects: GainNode | undefined;
let commonHits: GainNode | undefined;
let contact: { bus: GainNode; until: number } | undefined;
let activeMove: GainNode | undefined;
let music: ReturnType<typeof createSoundtrack> | undefined;
let musicPlaying = false;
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
    const playMusic = !document.hidden && musicOn && musicVolume > 0;
    const active = playMusic || (!document.hidden && soundOn);
    if (!ctx) {
      if (!active) return;
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      ctx = new C();
    }
    // Discard pending one-shots; keep the soundtrack's position during suspension.
    if (!soundOn || document.hidden) {
      effects?.disconnect();
      effects = undefined;
      commonHits = undefined;
      contact = undefined;
      activeMove = undefined;
    }
    if (!playMusic && musicPlaying) {
      music?.pause();
      musicPlaying = false;
    }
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
      commonHits = ctx.createGain();
      commonHits.connect(effects);
      loadSamples(ctx);
    }
    if (playMusic && !musicPlaying) {
      if (!music) {
        music = createSoundtrack(ctx);
        music.setVolume(musicVolume);
        music.scene(arenaScene ?? scene, musicArena);
      }
      music.start();
      musicPlaying = true;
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
function sample(name: Sample, volume: number, out: AudioNode | undefined = effects, when = 0, rate = 1) {
  const buffer = buffers.get(name);
  if (!out || !buffer) return false;
  try {
    const src = out.context.createBufferSource();
    const gain = out.context.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    gain.gain.value = volume;
    src.connect(gain).connect(out);
    src.start(when);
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

function play(tones: Tone[], out: AudioNode | undefined = effects) {
  if (!out) return;
  try {
    const t0 = out.context.currentTime + 0.01;
    for (const tn of tones) tone(out, t0, tn);
  } catch {
    /* never let a sound break the game */
  }
}

// Share a second of white noise between pack tears and filtered elemental sweeps.
let white: AudioBuffer | undefined;
type Sweep = { start: number; from: number; to: number; peak: number };
function noise(dur: number, vol: number, out: AudioNode | undefined = effects, sweep?: Sweep) {
  if (!out) return;
  const ac = out.context;
  try {
    if (!white) {
      white = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = white.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const start = sweep?.start ?? ac.currentTime + 0.01;
    const src = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    if (sweep) {
      f.type = "bandpass";
      f.frequency.setValueAtTime(sweep.from, start);
      f.frequency.exponentialRampToValueAtTime(sweep.to, start + dur);
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(vol * 0.6, start + dur * sweep.peak);
    } else {
      f.type = "highpass";
      f.frequency.value = 1800;
      g.gain.setValueAtTime(vol * 0.6, start);
    }
    g.gain.linearRampToValueAtTime(0, start + dur);
    src.buffer = white;
    src.loop = true;
    src.connect(f).connect(g).connect(out);
    src.start(start, Math.random());
    src.stop(start + dur);
  } catch {
    /* ignore */
  }
}

const blip = () => play([{ f: 880, dur: 0.08, type: "triangle", vol: 0.12 }]);

// FighterStage order (no cinematic combo slot). Body and plate are independent
// resonances; the call describes peak pitch, release pitch, flutter and length.
const contacts = [
  { material: "sol",  rate: 1.19, body: 194, plate: 1260, call: [840, 315,  9, 0.51] }, // phoenix
  { material: "btc",  rate: 0.78, body: 108, plate:  485, call: [108,  55, 24, 0.47] }, // bull
  { material: "eth",  rate: 0.86, body: 135, plate: 1510, call: [148,  43, 34, 0.55] }, // dragon
  { material: "bonk", rate: 1.32, body: 224, plate:  880, call: [330, 107, 19, 0.23] }, // dog
  { material: "pepe", rate: 0.93, body: 157, plate:  648, call: [183,  86, 47, 0.32] }, // frog
  { material: "btc",  rate: 1.24, body: 128, plate:  730, call: [240,  62, 90, 0.41] }, // NEXUS
  { material: "eth",  rate: 1.42, body: 186, plate: 1790, call: [510, 290,  6, 0.62] }, // wolf
  { material: "pepe", rate: 1.42, body: 247, plate: 1120, call: [360,  98, 61, 0.28] }, // scorpion
  { material: "sol",  rate: 0.84, body: 153, plate:  955, call: [161,  71, 29, 0.44] }, // tiger
  { material: "bonk", rate: 0.66, body:  98, plate:  395, call: [ 92,  48, 17, 0.39] }, // gorilla
  { material: "pepe", rate: 0.71, body: 118, plate:  569, call: [213,  67, 53, 0.45] }, // cobra
  { material: "sol",  rate: 1.47, body: 260, plate: 1630, call: [670, 191, 13, 0.34] }, // fox
] as const;
type Contact = (typeof contacts)[number];

function clang(out: AudioNode, start: number, plate: number, power: number) {
  // Inharmonic modes of a struck plate: the high partials die out first.
  [1, 1.53, 2.71, 4.18].forEach((ratio, i) => {
    tone(out, start, { f: plate * ratio, dur: 0.53 / (1 + i), attack: 0.0015, vol: power / (1 + i) });
  });
}

function roar(out: AudioNode, start: number, voice: Contact) {
  const ac = out.context;
  const [peak, release, flutter, dur] = voice.call;
  const end = start + dur;
  const throat = ac.createOscillator();
  const vibrato = ac.createOscillator();
  const depth = ac.createGain();
  const mouth = ac.createBiquadFilter();
  const amp = ac.createGain();
  throat.type = flutter >= 60 ? "square" : "sawtooth";
  throat.frequency.setValueAtTime(peak * 0.58, start);
  throat.frequency.exponentialRampToValueAtTime(peak, start + dur * 0.26);
  throat.frequency.exponentialRampToValueAtTime(release, end);
  vibrato.frequency.setValueAtTime(flutter, start);
  vibrato.frequency.linearRampToValueAtTime(flutter * 0.63, end);
  depth.gain.value = flutter < 15 ? 52 : 280;
  vibrato.connect(depth).connect(throat.detune);
  mouth.type = "lowpass";
  mouth.Q.value = 5;
  mouth.frequency.setValueAtTime(peak * 2, start);
  mouth.frequency.exponentialRampToValueAtTime(peak * 3 + 600, start + dur * 0.32);
  mouth.frequency.exponentialRampToValueAtTime(release * 3 + 120, end);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(0.083, start + dur * 0.18);
  amp.gain.linearRampToValueAtTime(0.052, start + dur * 0.65);
  amp.gain.exponentialRampToValueAtTime(0.0001, end);
  throat.connect(mouth).connect(amp).connect(out);
  for (const oscillator of [throat, vibrato]) {
    oscillator.start(start);
    oscillator.stop(end);
  }
  const hiss = voice.material === "pepe";
  noise(dur, hiss ? 0.18 : 0.13, out, { start, from: hiss ? 6300 : peak * 5, to: hiss ? 1800 : 220, peak: 0.24 });
}

function blast(out: AudioNode, t: number, voice: Contact) {
  const { body, plate, material } = voice;
  // Pressure wave, then debris and the fighter's voice behind the initial crack.
  tone(out, t, { f: body * 0.73, f2: 34, dur: 0.56, attack: 0.009, hold: 0.09, vol: 0.24 });
  noise(0.54, 0.48, out, { start: t, from: plate * 1.8, to: 82, peak: 0.045 });
  roar(out, t + 0.054, voice);
  if (material === "btc") clang(out, t + 0.048, plate, 0.12);
  if (material === "bonk") tone(out, t + 0.113, { f: body * 2, f2: 54, dur: 0.21, attack: 0.003, vol: 0.19 });
  if (material === "sol") noise(0.32, 0.12, out, { start: t + 0.09, from: 650, to: 6800, peak: 0.32 });
  if (material === "eth" || material === "pepe") {
    [1, 1.61, 0.83].forEach((ratio, i) => {
      const f = (material === "eth" ? plate * 1.9 : body) * ratio;
      tone(out, t + 0.08 + i * 0.054, { f, f2: material === "eth" ? f : f * 3.5, dur: 0.19, attack: 0.002, vol: 0.08 });
    });
  }
}

export function playContact(fighter: number, kind: "hit" | "block" | "heavy") {
  strike(fighter, kind);
}

function strike(fighter: number, kind: "hit" | "block" | "heavy" | "card") {
  if (!commonHits) return;
  try {
    const ac = commonHits.context;
    const now = ac.currentTime;
    // A deck update and a fighter strike may describe the same exchange.
    // Prefer the fighter cue regardless of which React effect ran first.
    if (kind === "card" && contact && now < contact.until) return;
    contact?.bus.gain.setTargetAtTime(0, now, 0.004);
    const bus = ac.createGain();
    bus.gain.value = kind === "card" ? 0.74 : 1;
    bus.connect(commonHits);
    const voice = contacts[fighter] ?? contacts[3];
    const pitch = 0.96 + Math.random() * 0.08;
    const t = now + 0.008;
    const block = kind === "block";
    const heavy = kind === "heavy";
    const body = voice.body * pitch;
    const plate = voice.plate * pitch;
    const rate = voice.rate * pitch * (heavy ? 0.8 : 1);
    const loaded = sample(voice.material, block ? 0.12 : 0.29, bus, t, rate);
    noise(block ? 0.063 : 0.105, loaded ? 0.22 : 0.37, bus, { start: t, from: plate * 4, to: body, peak: 0.025 });
    tone(bus, t, { f: body * 1.45, f2: block ? body : 51, dur: block ? 0.09 : 0.24, attack: 0.002, hold: 0.029, vol: 0.25 });
    if (block) {
      clang(bus, t, plate, 0.18);
      tone(bus, t + 0.033, { f: plate * 0.46, f2: plate, dur: 0.15, type: "triangle", vol: 0.12 });
    } else if (heavy) {
      blast(bus, t + 0.025, voice);
    } else if (voice.material === "btc") {
      clang(bus, t, plate, 0.1);
    }
    const until = t + (heavy ? 0.62 : block ? 0.21 : 0.29);
    contact = { bus, until };
    bus.gain.setTargetAtTime(0, until, 0.045);
    music?.duck(heavy ? 0.51 : block ? 0.21 : 0.16);
  } catch {
    /* optional audio device */
  }
}

export const sfx = {
  tap() {
    if (!sample("tap", 0.18)) blip();
  },
  deal() {
    if (!sample("deal", 0.3)) noise(0.09, 0.12);
  },
  impact(asset: number) {
    strike(asset, "card");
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
    if (effects) music?.duck(0.72);
    play([
      { f: 523, dur: 0.14, type: "triangle" },
      { f: 659, at: 0.12, dur: 0.14, type: "triangle" },
      { f: 784, at: 0.24, dur: 0.14, type: "triangle" },
      { f: 1047, at: 0.36, dur: 0.4, type: "triangle", vol: 0.2 },
    ]);
  },
  lose() {
    if (effects) music?.duck(0.8);
    play([
      { f: 392, dur: 0.2, type: "sawtooth", vol: 0.07 },
      { f: 330, at: 0.18, dur: 0.2, type: "sawtooth", vol: 0.07 },
      { f: 262, f2: 196, at: 0.36, dur: 0.45, type: "sawtooth", vol: 0.07 },
    ]);
  },
};

// Short tactical cues share the hit bus so cinematics can duck them too.
const skills: Record<string, Tone[]> = {
  "market-bull": [330, 494, 659].map((f,i)=>({f,at:i*.075,type:"triangle",dur:.27,vol:.13})),
  "market-bear": [311, 233, 147].map((f,i)=>({f,at:i*.1,type:"triangle",dur:.34,vol:.14})),
  "market-storm": [130,740,82,494].map((f,i)=>({f,f2:f/2,at:i*.07,type:"sawtooth",dur:.1,vol:.07})),
  "market-freeze": [1175,1760,2349].map((f,i)=>({f,at:i*.11,attack:.04,dur:.58,vol:.065})),
  "market-reversal": [
    {f:659,f2:247,type:"triangle",dur:.19,vol:.15},
    {f:247,f2:880,at:.15,type:"triangle",dur:.26,vol:.15},
  ],
  shield: [
    { f: 196, f2: 392, dur: 0.24, vol: 0.15 },
    { f: 588, at: 0.05, dur: 0.36, vol: 0.1 },
    { f: 784, at: 0.05, dur: 0.36, vol: 0.08 },
  ],
  boost: [
    { f: 147, f2: 880, type: "triangle", dur: 0.23, hold: 0.14, vol: 0.14 },
    { f: 880, f2: 1320, at: 0.16, dur: 0.12, vol: 0.09 },
  ],
  freeze: [2093, 1568, 1175, 1047].map((f, i) => ({ f, at: i * 0.042, attack: 0.002, dur: 0.28, vol: 0.08 })),
  counter: [
    { f: 660, f2: 110, type: "square", dur: 0.09, vol: 0.07 },
    { f: 165, f2: 988, at: 0.09, type: "triangle", dur: 0.17, hold: 0.1, vol: 0.17 },
  ],
  invert: [
    { f: 220, f2: 880, dur: 0.32, hold: 0.23, vol: 0.11 },
    { f: 880, f2: 220, dur: 0.32, hold: 0.23, vol: 0.11 },
  ],
  combo: [392, 494, 587, 784].map((f, i) => ({ f, at: i * 0.06, type: "square", dur: 0.14, vol: 0.065 })),
  ultimate: [
    { f: 55, f2: 440, dur: 0.35, type: "sawtooth", hold: 0.27, vol: 0.07 },
    { f: 220, f2: 45, at: 0.29, attack: 0.003, dur: 0.42, vol: 0.22 },
    { f: 660, at: 0.29, dur: 0.44, type: "triangle", vol: 0.12 },
    { f: 880, at: 0.29, dur: 0.44, vol: 0.09 },
  ],
  turn: [
    { f: 523, dur: 0.1, vol: 0.13 },
    { f: 784, at: 0.1, dur: 0.22, vol: 0.13 },
  ],
  risk: [
    { f: 330, f2: 311, type: "sawtooth", dur: 0.17, vol: 0.065 },
    { f: 233, f2: 165, type: "sawtooth", at: 0.13, dur: 0.24, vol: 0.07 },
  ],
  guard: [
    { f: 220, f2: 75, attack: 0.003, dur: 0.18, vol: 0.2 },
    { f: 1175, f2: 988, type: "triangle", attack: 0.002, dur: 0.13, vol: 0.12 },
  ],
  power: [
    { f: 98, f2: 196, type: "triangle", dur: 0.32, hold: 0.21, vol: 0.18 },
    { f: 294, at: 0.12, type: "square", dur: 0.22, vol: 0.06 },
  ],
  alert: [0, 0.14].map((at) => ({ f: 988, at, type: "square", dur: 0.09, hold: 0.05, vol: 0.06 })),
  swap: [
    { f: 392, f2: 784, dur: 0.11, hold: 0.06, vol: 0.14 },
    { f: 784, f2: 392, at: 0.11, dur: 0.11, hold: 0.06, vol: 0.14 },
  ],
};

export function playSkill(kind: string) {
  const cue = skills[kind];
  if (commonHits && Array.isArray(cue)) play(cue, commonHits);
}

// -------------------------------------------------------------- cinematics

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// A score uses fractions of the animation, except for the short impact transients.
// Keep those at their natural speed so a long finisher still lands sharply.
function moveVoices(out: AudioNode, start: number, length: number, finisher?: Contact) {
  const time = (at: number) => start + at * length;
  const volume = (type: OscillatorType) => type === "square" || type === "sawtooth" ? 0.06 : 0.12;

  function sweep(at: number, span: number, from: number, to: number, peak = 0.65) {
    noise(span * length, 0.26, out, { start: time(at), from, to, peak });
  }

  function glide(at: number, span: number, f: number, f2: number, type: OscillatorType = "triangle") {
    const dur = span * length;
    tone(out, time(at), { f, f2, dur, type, vol: volume(type), attack: Math.min(0.014, dur * 0.1), hold: dur * 0.6 });
  }

  function riff(at: number, step: number, notes: number[], type: OscillatorType = "triangle") {
    notes.forEach((note, i) => {
      const last = i === notes.length - 1;
      const dur = Math.min(last ? 0.52 : 0.32, length * step * (last ? 3 : 1.8));
      tone(out, time(at + i * step), { f: hz(note), dur, type, vol: volume(type), attack: dur * 0.04, hold: dur * 0.28 });
    });
  }

  function hit(at: number, material: (typeof impacts)[number], rate = 1, power = 1) {
    const t = time(at);
    if (!sample(material, 0.24 * power, out, t, rate)) {
      noise(0.14, 0.28 * power, out, { start: t, from: 4200 * rate, to: 220, peak: 0.03 });
    }
    tone(out, t, { f: 165 * rate, f2: 42, dur: 0.3, attack: 0.003, hold: 0.05, vol: 0.23 * power });
    if (finisher && at >= 0.5 && power >= 1) blast(out, t + 0.025, finisher);
  }

  function zap(at: number, pitch = 1) {
    glide(at, 0.085, 1900 * pitch, 130, "sawtooth");
    sweep(at, 0.1, 6800, 950, 0.05);
  }

  function bubble(at: number, pitch: number) {
    glide(at, 0.075, pitch, pitch * 3.2, "sine");
  }

  return { sweep, glide, riff, hit, zap, bubble };
}

// Rows follow cinematic IDs. Cue 4 is a victory, except in the combo row (6).
type Move = (voices: ReturnType<typeof moveVoices>) => void;
const moves: Move[][] = [
  [ // SOL
    function solarSlash({ sweep, glide, hit }) {
      sweep(0, 0.48, 430, 6500);
      glide(0.24, 0.28, 1500, 160);
      hit(0.47, "sol", 1.32);
      sweep(0.47, 0.42, 3800, 260, 0.05);
    },
    function meteorRain({ glide, hit }) {
      [0, 0.19, 0.34, 0.48].forEach((at, i) => {
        glide(at, 0.21, 1120 - 160 * i, 75);
        hit(at + 0.18, "sol", 1.45 - i * 0.22, i === 3 ? 1 : 0.46);
      });
    },
    function phoenixDive({ glide, sweep, hit, riff }) {
      glide(0, 0.27, 330, 1320);
      glide(0.24, 0.35, 1320, 80, "sawtooth");
      sweep(0.14, 0.52, 3600, 370);
      hit(0.56, "sol", 0.88);
      riff(0.63, 0.07, [76, 79, 84]);
    },
    function supernova({ sweep, glide, hit }) {
      sweep(0, 0.51, 180, 4200, 0.9);
      glide(0, 0.48, 55, 440);
      glide(0.18, 0.3, 1760, 440);
      hit(0.56, "sol", 0.72);
      sweep(0.56, 0.44, 5200, 110, 0.04);
      glide(0.57, 0.4, 110, 38, "sine");
    },
    function renacimiento({ sweep, riff, glide }) {
      sweep(0, 0.73, 240, 3100);
      glide(0, 0.34, 82, 330, "sine");
      riff(0.14, 0.105, [57, 64, 69, 72, 76, 81]);
      riff(0.56, 0.1, [84, 88], "sine");
    },
  ],
  [ // BTC
    function goldenRush({ riff, sweep, hit }) {
      riff(0, 0.08, [55, 59, 62, 67, 71], "sawtooth");
      sweep(0.08, 0.5, 190, 2800);
      hit(0.49, "btc", 1.23);
      riff(0.52, 0.075, [83, 86, 91], "sine");
    },
    function earthquake({ glide, hit, sweep }) {
      glide(0, 0.95, 82, 38, "sawtooth");
      sweep(0, 0.92, 670, 120, 0.35);
      [0.08, 0.28, 0.43, 0.54, 0.68].forEach((at, i) => hit(at, "btc", 1.1 - i * 0.11, i === 4 ? 1 : 0.5));
    },
    function ironHorns({ glide, hit }) {
      for (const at of [0, 0.36]) {
        glide(at, 0.29, 98, 196, "sawtooth");
        glide(at, 0.29, 147, 294);
        hit(at + 0.24, "btc", at ? 0.82 : 1.24, at ? 1 : 0.7);
      }
    },
    function bullMarket({ riff, hit }) {
      riff(0, 0.085, [43, 50, 47, 55, 52, 59, 62, 67], "sawtooth");
      hit(0.17, "btc", 1.5, 0.42);
      hit(0.34, "btc", 1.3, 0.56);
      hit(0.6, "btc", 0.9);
      riff(0.6, 0.075, [67, 71, 74]);
    },
    function goldenKing({ riff, hit }) {
      hit(0, "btc", 0.8, 0.66);
      riff(0.04, 0.15, [48, 55, 60, 64, 67], "sawtooth");
      riff(0.04, 0.15, [55, 62, 67, 71, 74]);
      riff(0.64, 0.055, [84, 88, 91, 96], "sine");
    },
  ],
  [ // ETH
    function thunderBreath({ sweep, zap, hit }) {
      sweep(0, 0.76, 350, 5800, 0.5);
      zap(0.21);
      zap(0.32, 0.68);
      zap(0.47, 1.3);
      hit(0.55, "eth", 0.84);
    },
    function crystalStorm({ riff, hit, sweep }) {
      riff(0, 0.069, [91, 83, 88, 79, 86, 76, 83, 74, 79], "sine");
      sweep(0.12, 0.63, 5700, 1700);
      hit(0.35, "eth", 1.55, 0.5);
      hit(0.61, "eth", 1.15);
    },
    function dimensionalRift({ glide, sweep, hit }) {
      glide(0, 0.53, 147, 1175, "sine");
      glide(0, 0.53, 1175, 147, "sine");
      sweep(0, 0.51, 2800, 250, 0.78);
      hit(0.53, "eth", 0.69);
      glide(0.54, 0.43, 294, 880, "sine");
    },
    function absoluteZero({ sweep, riff, hit }) {
      sweep(0, 0.47, 4500, 160, 0.22);
      riff(0, 0.09, [93, 88, 81, 76], "sine");
      // A moment of silence before the ice breaks.
      hit(0.62, "eth", 1.4);
      sweep(0.62, 0.3, 7200, 1800, 0.04);
      riff(0.65, 0.05, [100, 95, 88], "sine");
    },
    function dragonAscension({ glide, zap, riff }) {
      glide(0, 0.58, 73, 294, "sawtooth");
      zap(0.17);
      zap(0.4, 1.4);
      riff(0.1, 0.086, [50, 57, 62, 66, 69, 74, 81, 86]);
      riff(0.53, 0.086, [78, 81, 90], "sine");
    },
  ],
  [ // BONK
    function sonicDash({ glide, sweep, hit }) {
      glide(0, 0.3, 170, 1100, "square");
      sweep(0.04, 0.42, 860, 6200);
      hit(0.36, "bonk", 1.42);
      glide(0.37, 0.46, 730, 74);
    },
    function bonk({ glide, hit }) {
      glide(0, 0.4, 260, 570);
      hit(0.432, "bonk", 0.76);
      glide(0.432, 0.16, 810, 180, "square");
      glide(0.59, 0.22, 180, 370);
      hit(0.78, "bonk", 1.65, 0.35);
    },
    function rocketMode({ sweep, glide, hit }) {
      hit(0, "bonk", 0.95, 0.55);
      sweep(0, 0.82, 210, 3300, 0.58);
      glide(0.08, 0.66, 64, 960, "sawtooth");
      hit(0.7, "bonk", 1.16);
    },
    function infiniteCombo({ hit, riff }) {
      [0, 0.16, 0.29, 0.4, 0.49, 0.56, 0.62, 0.72].forEach((at, i) => {
        hit(at, "bonk", i === 7 ? 0.78 : 1 + i * 0.14, i === 7 ? 1 : 0.38);
      });
      riff(0.4, 0.065, [67, 72, 76, 79, 84], "square");
    },
    function victoryRush({ riff, hit }) {
      riff(0, 0.078, [60, 64, 67, 72, 67, 72, 76, 79, 84], "square");
      hit(0.23, "bonk", 1.4, 0.5);
      hit(0.62, "bonk", 1.1, 0.65);
      riff(0.47, 0.078, [64, 67, 72]);
    },
  ],
  [ // PEPE
    function toxicSplash({ bubble, hit, sweep }) {
      bubble(0, 155);
      bubble(0.13, 240);
      bubble(0.22, 390);
      hit(0.36, "pepe", 0.91);
      sweep(0.36, 0.56, 2600, 380, 0.09);
      bubble(0.68, 190);
    },
    function acidRain({ bubble, sweep, hit }) {
      sweep(0, 0.96, 5200, 1700, 0.38);
      [490, 240, 390, 180, 310, 460, 210, 150].forEach((f, i) => bubble(i * 0.1, f));
      hit(0.58, "pepe", 1.32);
    },
    function mindTrick({ glide, riff, hit, bubble }) {
      glide(0, 0.41, 330, 466, "sine");
      glide(0.41, 0.45, 466, 330, "sine");
      riff(0.08, 0.105, [76, 70, 75, 69, 75, 70, 76], "sine");
      hit(0.71, "pepe", 1.45, 0.54);
      bubble(0.74, 93);
    },
    function mutation({ bubble, glide, hit }) {
      [290, 216, 144, 102].forEach((f, i) => bubble(i * 0.12, f));
      glide(0.12, 0.52, 392, 56, "sawtooth");
      hit(0.59, "pepe", 0.64);
      glide(0.59, 0.38, 62, 145, "square");
    },
    function memeOverlord({ riff, bubble, hit }) {
      riff(0, 0.105, [55, 62, 65, 64, 62, 67, 71, 74], "square");
      bubble(0.12, 196);
      bubble(0.34, 247);
      hit(0.52, "pepe", 1.17, 0.68);
      bubble(0.77, 392);
    },
  ],
  [ // NEXUS
    function laserExecution({ glide, zap, hit }) {
      glide(0, 0.34, 110, 1760, "square");
      zap(0.38, 1.55);
      glide(0.38, 0.31, 2450, 52, "sawtooth");
      hit(0.58, "sol", 0.69);
    },
    function systemOverride({ riff, zap, hit }) {
      riff(0, 0.045, [84, 72, 84, 66, 78], "square");
      zap(0.24, 0.6);
      riff(0.35, 0.045, [78, 66, 72, 60, 54], "square");
      hit(0.6, "eth", 0.72);
      zap(0.71, 0.45);
    },
    function blackHole({ sweep, glide, hit }) {
      sweep(0, 0.64, 4200, 100, 0.45);
      glide(0, 0.65, 600, 35, "sawtooth");
      glide(0.16, 0.49, 301, 35, "sine");
      hit(0.72, "btc", 0.58);
    },
    function omegaProtocol({ glide, zap, hit, sweep }) {
      for (const at of [0, 0.19, 0.38]) {
        glide(at, 0.12, 220, 330, "square");
        zap(at + 0.1, 0.58);
      }
      hit(0.62, "btc", 0.73);
      sweep(0.62, 0.38, 6100, 150, 0.04);
      glide(0.62, 0.37, 440, 40, "sawtooth");
    },
    function gameOver({ riff, glide, hit }) {
      riff(0, 0.12, [76, 75, 72, 67, 63, 60], "square");
      hit(0.6, "btc", 0.65, 0.7);
      glide(0.6, 0.39, 131, 32, "sawtooth");
    },
  ],
  [ // Combos
    function goldenSun({ sweep, riff, hit }) {
      sweep(0, 0.51, 280, 5100);
      riff(0, 0.094, [48, 55, 60, 64, 67], "sawtooth");
      hit(0.44, "sol", 1.25, 0.68);
      hit(0.57, "btc", 0.93);
      riff(0.57, 0.066, [79, 84, 88, 91], "sine");
    },
    function plasmaStorm({ zap, glide, hit }) {
      glide(0, 0.51, 98, 784, "sawtooth");
      [1, 1.4, 0.78, 1.6].forEach((pitch, i) => zap(0.08 + i * 0.12, pitch));
      hit(0.48, "eth", 1.36, 0.7);
      hit(0.62, "sol", 0.84);
    },
    function diamondImpact({ riff, hit, sweep }) {
      hit(0, "btc", 0.78, 0.62);
      riff(0.09, 0.068, [74, 81, 86, 93, 98], "sine");
      sweep(0.14, 0.43, 360, 4700);
      hit(0.51, "btc", 1.14, 0.76);
      hit(0.55, "eth", 1.43, 0.84);
      riff(0.57, 0.063, [93, 86, 81, 74], "sine");
    },
    function memeApocalypse({ bubble, hit, glide }) {
      [0, 0.17, 0.31, 0.42].forEach((at, i) => {
        bubble(at, 180 + i * 80);
        hit(at + 0.075, "bonk", 1 + 0.2 * i, 0.5);
      });
      glide(0.48, 0.24, 987, 55, "square");
      hit(0.67, "pepe", 0.74);
    },
    function solarRocket({ glide, hit, sweep }) {
      hit(0, "bonk", 1.38, 0.74);
      glide(0.04, 0.44, 98, 1568, "square");
      sweep(0.04, 0.58, 310, 5100, 0.78);
      glide(0.43, 0.23, 1568, 82);
      hit(0.61, "sol", 0.77);
      sweep(0.61, 0.39, 2700, 190, 0.05);
    },
    function toxicLightning({ bubble, zap, hit }) {
      [0, 0.2, 0.36].forEach((at, i) => {
        bubble(at, 130 * (i + 1));
        zap(at + 0.08, 1.35 - i * 0.36);
      });
      hit(0.51, "pepe", 1.2, 0.7);
      hit(0.63, "eth", 0.95);
      bubble(0.78, 235);
    },
    function tripleSynergy({ riff, sweep, hit }) {
      riff(0, 0.095, [48, 55, 60, 64, 67, 72, 76]);
      riff(0.19, 0.095, [67, 71, 74, 79, 84], "sine");
      sweep(0, 0.64, 180, 5400, 0.82);
      hit(0.19, "btc", 0.91, 0.54);
      hit(0.38, "eth", 1.31, 0.62);
      hit(0.57, "sol", 1.04);
      riff(0.57, 0.065, [84, 88, 91, 96], "sine");
    },
    function permafrost({ riff, sweep, zap, hit }) {
      riff(0, 0.075, [98, 93, 90, 86, 81], "sine");
      sweep(0, 0.51, 6100, 310);
      zap(0.41, 1.35);
      hit(0.54, "eth", 0.81);
      riff(0.56, 0.046, [86, 93, 98, 102, 105], "sine");
    },
    function thunderRush({ glide, zap, hit }) {
      glide(0, 0.49, 140, 1120, "square");
      [0.09, 0.29, 0.43].forEach((at, i) => {
        hit(at, "bonk", 1 + i * 0.24, 0.5);
        zap(at + 0.05, 0.7 + i * 0.35);
      });
      hit(0.61, "eth", 0.78);
    },
    function plagueBloom({ bubble, sweep, glide, hit }) {
      [128, 197, 264, 342, 458].forEach((f, i) => bubble(i * 0.086, f));
      glide(0.24, 0.32, 110, 660, "sawtooth");
      hit(0.53, "pepe", 0.68);
      sweep(0.53, 0.45, 6700, 440, 0.04);
      bubble(0.69, 175);
      bubble(0.8, 82);
    },
    function goldenQuake({ hit, riff, glide }) {
      glide(0, 0.88, 113, 38);
      riff(0, 0.1, [43, 50, 55, 59, 62, 67], "sawtooth");
      [0, 0.2, 0.4, 0.6].forEach((at, i) => hit(at, "btc", 1.2 - i * 0.19, 0.46 + i * 0.18));
      riff(0.6, 0.07, [79, 83, 86, 91], "sine");
    },
    function twilightSpirits({ glide, riff, sweep, hit }) {
      glide(0, 0.55, 523, 65, "sine");
      riff(0, 0.089, [72, 75, 79, 82, 84, 87]);
      sweep(0.15, 0.39, 360, 3300, 0.9);
      hit(0.56, "eth", 0.65);
      riff(0.56, 0.065, [91, 87, 84, 79, 84], "sine");
    },
  ],
  [ // Frostfang
    function glacialBite({ sweep, hit, riff }) {
      sweep(0, 0.33, 750, 6600);
      hit(0.33, "eth", 1.58, 0.75);
      hit(0.44, "eth", 1.13);
      riff(0.45, 0.057, [103, 98, 91, 86, 79], "sine");
    },
    function polarHowl({ glide, sweep, hit }) {
      sweep(0, 0.89, 3200, 480, 0.28);
      glide(0, 0.4, 294, 880, "sine");
      glide(0.16, 0.24, 588, 1320, "sine");
      glide(0.4, 0.51, 880, 392, "sine");
      hit(0.59, "eth", 1.27, 0.7);
    },
    function icefall({ glide, hit, riff }) {
      [0, 0.17, 0.31, 0.49].forEach((at, i) => {
        glide(at, 0.18, 2600 - i * 310, 380, "sine");
        hit(at + 0.16, "eth", 1.68 - i * 0.24, i === 3 ? 1 : 0.44);
      });
      riff(0.66, 0.05, [93, 98, 90, 86], "sine");
    },
    function blizzardPack({ sweep, riff, hit }) {
      sweep(0, 0.6, 600, 7200, 0.82);
      riff(0, 0.063, [86, 98, 93, 90, 102, 98, 93, 86], "sine");
      hit(0.33, "eth", 1.6, 0.48);
      hit(0.59, "eth", 0.85);
      sweep(0.59, 0.41, 6200, 650, 0.06);
    },
    function auroraAlpha({ sweep, glide, riff }) {
      sweep(0, 0.82, 300, 3900);
      glide(0, 0.42, 147, 587, "sine");
      riff(0.08, 0.108, [62, 69, 74, 78, 81, 86, 90]);
      riff(0.4, 0.054, [93, 90, 98, 93, 102, 98, 105], "sine");
    },
  ],
  [ // Venom
    function stingerStrike({ bubble, glide, hit, sweep }) {
      bubble(0, 196);
      glide(0.1, 0.27, 170, 1350, "sawtooth");
      hit(0.36, "pepe", 1.47);
      sweep(0.36, 0.48, 7200, 1400, 0.04);
      bubble(0.61, 107);
    },
    function pincerLock({ hit, glide, bubble }) {
      for (const at of [0, 0.31]) {
        glide(at, 0.21, 740, 130, "square");
        hit(at + 0.18, "bonk", at ? 0.85 : 1.35, 0.78);
      }
      bubble(0.57, 320);
      bubble(0.69, 165);
      bubble(0.79, 98);
    },
    function venomVolley({ bubble, hit, sweep }) {
      [0, 0.16, 0.3, 0.42, 0.53].forEach((at, i) => {
        bubble(at, 124 + i * 55);
        sweep(at + 0.06, 0.14, 5100, 970, 0.1);
        hit(at + 0.15, "pepe", 1.54 - i * 0.17, i === 4 ? 1 : 0.37);
      });
    },
    function toxicSpiral({ bubble, glide, sweep, hit }) {
      glide(0, 0.62, 90, 1080, "sawtooth");
      [144, 290, 170, 356, 210, 436, 270].forEach((f, i) => bubble(i * 0.087, f));
      hit(0.64, "pepe", 0.62);
      sweep(0.64, 0.35, 6400, 140, 0.08);
    },
    function scorpionThrone({ bubble, riff, hit }) {
      riff(0, 0.11, [45, 52, 57, 58, 61, 64, 69], "sawtooth");
      [110, 165, 220, 330].forEach((f, i) => bubble(0.06 + i * 0.16, f));
      hit(0.66, "pepe", 0.87, 0.74);
      riff(0.66, 0.06, [81, 85, 88]);
    },
  ],
  [ // Raijin
    function voltClaws({ zap, hit, sweep }) {
      [1.45, 1.1, 0.75].forEach((pitch, i) => zap(i * 0.18, pitch));
      hit(0.44, "eth", 1.23);
      sweep(0.44, 0.42, 2500, 155, 0.07);
    },
    function thunderDrum({ hit, zap, glide }) {
      [0, 0.11, 0.3, 0.41, 0.61].forEach((at, i) => hit(at, "btc", i % 2 ? 1.36 : 0.79, i === 4 ? 1 : 0.55));
      zap(0.2, 0.82);
      zap(0.51, 1.4);
      glide(0.62, 0.35, 123, 41, "sawtooth");
    },
    function lightningPounce({ glide, zap, hit }) {
      glide(0, 0.32, 130, 2093, "square");
      zap(0.33, 1.55);
      glide(0.39, 0.2, 1760, 64, "sawtooth");
      hit(0.56, "eth", 0.9);
      zap(0.63, 0.62);
    },
    function stormCage({ zap, glide, hit, sweep }) {
      glide(0, 0.64, 82, 329, "square");
      [0.58, 1.25, 0.77, 1.48, 0.92, 1.63].forEach((pitch, i) => zap(i * 0.106, pitch));
      hit(0.65, "eth", 0.74);
      sweep(0.65, 0.35, 4200, 110, 0.04);
    },
    function skyShogun({ hit, zap, riff }) {
      hit(0, "btc", 0.9, 0.65);
      riff(0.05, 0.095, [50, 57, 62, 65, 69, 72, 74, 81], "square");
      zap(0.19, 0.75);
      zap(0.47, 1.25);
      riff(0.62, 0.069, [86, 89, 93]);
    },
  ],
  [ // Titan
    function graniteFist({ glide, hit, sweep }) {
      glide(0, 0.39, 66, 217, "sawtooth");
      sweep(0.11, 0.31, 1800, 210);
      hit(0.4, "btc", 0.74);
      glide(0.4, 0.53, 97, 34, "sine");
    },
    function faultLine({ hit, sweep, glide }) {
      hit(0, "btc", 0.93);
      sweep(0, 0.83, 120, 1500);
      glide(0.03, 0.92, 114, 39, "sawtooth");
      [0.24, 0.41, 0.53, 0.62].forEach((at, i) => hit(at, "bonk", 1.35 - i * 0.27, 0.42 + i * 0.13));
    },
    function boulderBarrage({ glide, hit }) {
      [0, 0.21, 0.36, 0.5].forEach((at, i) => {
        glide(at, 0.2, 310 - i * 45, 52);
        hit(at + 0.18, "btc", 1.31 - i * 0.22, 0.53 + i * 0.15);
      });
    },
    function seismicClap({ glide, sweep, hit }) {
      glide(0, 0.48, 65, 196, "sawtooth");
      glide(0, 0.48, 587, 196);
      hit(0.55, "bonk", 1.22, 0.66);
      hit(0.58, "btc", 0.58);
      sweep(0.56, 0.43, 4900, 84, 0.03);
    },
    function mountainKing({ hit, glide, riff }) {
      [0, 0.1, 0.28, 0.38].forEach((at, i) => hit(at, "btc", i % 2 ? 0.74 : 1.12, 0.67));
      glide(0.21, 0.52, 49, 147, "sawtooth");
      riff(0.35, 0.105, [43, 50, 55, 59, 67]);
      riff(0.56, 0.105, [62, 67, 74], "sawtooth");
    },
  ],
  [ // Nyx
    function shadowCoil({ sweep, glide, hit }) {
      sweep(0, 0.54, 3700, 180, 0.88);
      glide(0, 0.55, 415, 52, "sine");
      glide(0.21, 0.34, 622, 104, "sine");
      hit(0.55, "eth", 0.61);
      glide(0.56, 0.39, 104, 46);
    },
    function duskFangs({ sweep, hit, glide }) {
      for (const at of [0, 0.33]) {
        sweep(at, 0.25, 150, 3300, 0.9);
        hit(at + 0.23, "pepe", at ? 0.68 : 1.1, 0.82);
        glide(at + 0.23, 0.25, 311, 52, "sine");
      }
    },
    function hypnoticGaze({ glide, riff }) {
      glide(0, 0.92, 138, 104, "sine");
      glide(0, 0.92, 140, 110, "sine");
      riff(0.06, 0.094, [68, 75, 74, 68, 75, 74, 68, 63], "sine");
    },
    function eclipse({ glide, sweep, hit }) {
      glide(0, 0.52, 784, 37, "sine");
      sweep(0, 0.52, 3200, 90, 0.7);
      hit(0.66, "btc", 0.54);
      glide(0.66, 0.33, 196, 49, "sawtooth");
      glide(0.66, 0.33, 294, 73, "sine");
    },
    function midnightEmpress({ glide, riff, sweep }) {
      glide(0, 0.77, 52, 104);
      riff(0, 0.11, [68, 75, 71, 78, 75, 83, 80], "sine");
      sweep(0.28, 0.42, 180, 2200, 0.8);
      riff(0.44, 0.11, [63, 66, 68]);
    },
  ],
  [ // Kitsu
    function foxfire({ riff, glide, sweep, hit }) {
      riff(0, 0.065, [69, 72, 76, 81]);
      glide(0.2, 0.22, 880, 1760, "sine");
      hit(0.42, "sol", 1.4);
      sweep(0.42, 0.44, 4400, 680, 0.08);
      riff(0.55, 0.068, [93, 88, 84], "sine");
    },
    function mirrorDance({ riff, hit }) {
      riff(0, 0.075, [69, 72, 76, 79, 81]);
      riff(0.15, 0.075, [93, 91, 88, 84, 81], "sine");
      hit(0.48, "sol", 1.52, 0.72);
      riff(0.54, 0.075, [76, 79, 81]);
    },
    function spiritSeals({ riff, sweep, hit }) {
      [69, 76, 81].forEach((note, i) => {
        sweep(i * 0.21, 0.17, 420, 3200);
        riff(i * 0.21 + 0.08, 0.055, [note, note + 12], "sine");
      });
      hit(0.63, "eth", 1.21);
    },
    function nineTails({ riff, glide, hit, sweep }) {
      riff(0, 0.069, [57, 64, 69, 72, 76, 79, 81, 84, 88]);
      glide(0.14, 0.44, 220, 1760, "sine");
      hit(0.59, "sol", 0.91);
      sweep(0.59, 0.4, 5900, 330, 0.04);
    },
    function sakuraFestival({ riff, sweep }) {
      riff(0, 0.088, [69, 73, 76, 78, 81, 78, 76, 81, 85]);
      sweep(0.18, 0.58, 520, 3200);
      riff(0.35, 0.088, [88, 90, 93, 88, 97], "sine");
    },
  ],
];

export function playMove(asset: number, variant: number, durationMs: number, rival: boolean) {
  const score = moves[asset]?.[variant];
  if (!score || !effects || !commonHits || !Number.isFinite(durationMs) || durationMs <= 0) return;
  try {
    const ac = effects.context;
    const now = ac.currentTime;
    const start = now + 0.01;
    const length = durationMs / 1000;
    const end = start + length;
    const bus = ac.createGain();
    bus.gain.value = rival ? 0.76 : 0.9;
    const release = Math.min(0.08, length * 0.15);
    bus.gain.setTargetAtTime(0, end - release, release / 6);
    if (typeof ac.createStereoPanner === "function") {
      const pan = ac.createStereoPanner();
      pan.pan.setValueAtTime(rival ? 0.42 : -0.42, start);
      pan.pan.linearRampToValueAtTime(rival ? -0.2 : 0.2, start + length * 0.6);
      bus.connect(pan).connect(effects);
    } else {
      bus.connect(effects);
    }
    const fighter = asset > COMBO ? asset - 1 : asset;
    const finisher = variant === 3 && asset !== COMBO ? contacts[fighter] : undefined;
    score(moveVoices(bus, start, length, finisher));

    // Only one cinematic is on screen; fade any preview it replaced.
    activeMove?.gain.setTargetAtTime(0, now, 0.008);
    activeMove = bus;
    music?.duck(length);

    // This also ducks hits triggered earlier in the same frame, including their bass.
    const level = commonHits.gain;
    level.cancelScheduledValues(now);
    level.setTargetAtTime(0.2, now, 0.004);
    level.setTargetAtTime(1, end, 0.045);
    return () => {
      if (activeMove !== bus) return;
      activeMove = undefined;
      const t = ac.currentTime;
      bus.gain.setTargetAtTime(0, t, 0.008);
      level.cancelScheduledValues(t);
      level.setTargetAtTime(1, t, 0.045);
    };
  } catch {
    /* optional audio device */
  }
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
