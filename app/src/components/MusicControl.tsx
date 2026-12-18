import { useEffect, useRef, useState } from "react";
import { ChevronDown, Music2 } from "lucide-react";
import { isMusicOn, setMusicOn, setMusicVolume } from "../lib/fx";
import { local as l } from "./CardView";

const key = "candle-clash:music-volume";
function readVolume() {
  try {
    const n = Number(localStorage.getItem(key));
    if (n >= 1 && n <= 100) return n;
  } catch { /* use default */ }
  return 80;
}

export function MusicControl() {
  const [on, setOn] = useState(isMusicOn);
  const [volume, setVolume] = useState(readVolume);
  const menu = useRef<HTMLDetailsElement>(null);
  const label = l("Music volume", "Volumen de la música");
  useEffect(() => {
    setMusicVolume(volume / 100);
  }, [volume]);
  useEffect(() => {
    const el = menu.current!;
    const close = (e: Event) => {
      if (!el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, []);
  function toggle(value: boolean) {
    setMusicOn(value);
    setOn(value);
  }
  return <div className="music-control">
    <button className={`sound-toggle ${on ? "is-on" : ""}`} aria-pressed={on}
      aria-label={l("Music","Música")} title={on ? l("Pause music","Pausar música") : l("Play music","Activar música")}
      onClick={() => toggle(!on)}>
      {on ? <span className="music-meter" aria-hidden><i/><i/><i/><i/><i/></span> : <Music2 size={18} aria-hidden/>}
      <span className="music-label">{l("Music","Música")}</span>
    </button>
    <details ref={menu} onKeyDown={e => {
      if (e.key === "Escape") {
        e.currentTarget.open = false;
        e.currentTarget.querySelector("summary")?.focus();
      }
    }}>
      <summary aria-label={label} title={label}><ChevronDown size={15}/></summary>
      <label>{label}<b>{on ? volume : 0}%</b>
        <input type="range" min="0" max="100" value={on ? volume : 0} aria-label={label}
          onChange={e => {
            const n = e.target.valueAsNumber;
            if (!n) return toggle(false);
            setVolume(n);
            try { localStorage.setItem(key, String(n)); } catch { /* session only */ }
            if (!on) toggle(true);
          }}/>
      </label>
    </details>
  </div>;
}
