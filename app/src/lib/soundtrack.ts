// Exact musical lengths in seconds, excluding the circular MP3 handles
// rendered by scripts/music.py. Zero means play through the final decay once.
const lengths = {
  lobby: 60,
  collection: 72,
  select: 64,
  battle: 66.67,
  clutch: 45.71,
  boss: 60,
  win: 0,
  lose: 0,
};
type Scene = keyof typeof lengths;
const handle = 0.1;

export function createSoundtrack(ac: AudioContext) {
  const volume = ac.createGain();
  const mix = ac.createGain();
  mix.connect(volume).connect(ac.destination);
  volume.gain.value = 0.32;
  let duckUntil = 0;
  let running = false;
  let target: Scene = "lobby";
  let arena = 0;
  let pending: AbortController | undefined;
  let current: { name: Scene; source: AudioBufferSourceNode; gain: GainNode; origin: number } | undefined;
  let paused: { buffer: AudioBuffer; offset: number } | undefined;
  let finished = false;

  function fadeOut(seconds: number) {
    if (!current) return;
    const { source, gain } = current;
    current = undefined;
    gain.gain.setTargetAtTime(0, ac.currentTime, seconds / 6);
    source.stop(ac.currentTime + seconds);
  }

  function play(name: Scene, buffer: AudioBuffer, offset: number) {
    const source = ac.createBufferSource();
    const gain = ac.createGain();
    const duration = lengths[name];
    source.buffer = buffer;
    source.loop = duration > 0;
    if (source.loop) {
      source.loopStart = handle;
      source.loopEnd = handle + duration;
    }
    source.connect(gain).connect(mix);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (current?.source === source) {
        current = undefined;
        finished = name === target && !source.loop;
      }
    };
    const now = ac.currentTime;
    const fade = !duration ? 0.1 : current ? 0.32 : 0.06;
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(1, now, fade / 6);
    source.start(now, offset);
    fadeOut(fade);
    current = { name, source, gain, origin: now - offset };
  }

  // Keep the outgoing arrangement alive until the new one is decoded. A
  // decode already in flight may finish after abort, even after another start.
  async function load(name: Scene) {
    const request = new AbortController();
    pending = request;
    try {
      const response = await fetch(`/audio/music/${name}.mp3`, { signal: request.signal });
      if (!response.ok) throw new Error(response.statusText);
      const buffer = await ac.decodeAudioData(await response.arrayBuffer());
      if (request.signal.aborted) return;
      // Different arena entrances on full eight-bar phrases of the 40-bar score.
      const bar = name === "battle" ? [0, 8, 24, 32, 0, 8][arena] ?? 0 : 0;
      play(name, buffer, lengths[name] ? handle + (lengths[name] * bar) / 40 : 0);
    } catch {
      if (!request.signal.aborted) fadeOut(0.3);
    } finally {
      if (pending === request) pending = undefined;
    }
  }

  function start() {
    running = true;
    if (pending || current?.name === target || finished) return;
    if (paused) {
      play(target, paused.buffer, paused.offset);
      paused = undefined;
    } else {
      void load(target);
    }
  }

  function pause() {
    running = false;
    pending?.abort();
    pending = undefined;
    if (current?.name === target && current.source.buffer) {
      const elapsed = ac.currentTime - current.origin;
      const duration = lengths[target];
      const offset = duration ? handle + ((elapsed - handle) % duration) : elapsed;
      paused = { buffer: current.source.buffer, offset };
    }
    fadeOut(0.035);
  }

  return {
    start,
    pause,
    stop() {
      pause();
      paused = undefined;
      finished = false;
      duckUntil = 0;
      mix.gain.cancelScheduledValues(ac.currentTime);
      mix.gain.setValueAtTime(1, ac.currentTime);
    },
    setVolume(v: number) {
      if (Number.isFinite(v)) volume.gain.setTargetAtTime(0.32 * Math.max(0, Math.min(1, v)), ac.currentTime, 0.012);
    },
    duck(seconds: number) {
      if (!running || !Number.isFinite(seconds) || seconds <= 0) return;
      const now = ac.currentTime;
      duckUntil = Math.max(duckUntil, now + seconds);
      mix.gain.cancelScheduledValues(now);
      mix.gain.setTargetAtTime(0.38, now, 0.009);
      mix.gain.setTargetAtTime(1, duckUntil, 0.085);
    },
    scene(name: string, nextArena: number) {
      if (!Object.prototype.hasOwnProperty.call(lengths, name)) return;
      arena = nextArena;
      if (target === name) return;
      target = name as Scene;
      paused = undefined;
      finished = false;
      pending?.abort();
      pending = undefined;
      if (running) start();
    },
  };
}
