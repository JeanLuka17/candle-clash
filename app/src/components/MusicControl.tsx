import { useEffect, useRef, useState } from "react";
import { ChevronDown, Music2 } from "lucide-react";
import { getAudioVolume, setAudioVolume } from "../lib/fx";
import { local as l } from "./CardView";

export function MusicControl() {
  const [volume, setVolume] = useState(getAudioVolume);
  const on = volume > 0;
  const lastVolume = useRef(volume || 80);
  const menu = useRef<HTMLDetailsElement>(null);
  const label = l("Volume: music and effects", "Volumen: música y efectos");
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
  function changeVolume(value: number) {
    if (value > 0) lastVolume.current = value;
    setAudioVolume(value);
    setVolume(value);
  }
  return <div className="music-control">
    <button className={`sound-toggle ${on ? "is-on" : ""}`} aria-pressed={on}
      aria-label={l("Music","Música")} title={on ? l("Mute audio","Silenciar audio") : l("Enable audio","Activar audio")}
      onClick={() => changeVolume(on ? 0 : lastVolume.current)}>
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
      <label>{label}<b>{volume}%</b>
        <input type="range" min="0" max="100" value={volume} aria-label={label}
          onChange={e => changeVolume(e.target.valueAsNumber)}/>
      </label>
    </details>
  </div>;
}
