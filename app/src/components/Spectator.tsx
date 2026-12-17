import { useEffect, useState } from "react";
import { Eye, Radio } from "lucide-react";
import { DUEL_RESOLVED, DUEL_RUNNING, fmtUsdc } from "../lib/config";
import { fetchArena, type Duel } from "../lib/game";
import { local as l } from "./CardView";
import { LiveDuel } from "./LiveDuel";

export function Spectator() {
  const [games, setGames] = useState<Duel[]>();
  const [watching, setWatching] = useState<Duel>();
  const [error, setError] = useState(false);
  const [now, setNow] = useState(Math.floor(Date.now()/1000));
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let closed = false;
    let timer: number;
    async function read() {
      try {
        const result = await fetchArena();
        if (closed) return;
        setGames(result);
        setError(false);
      } catch { if (!closed) setError(true); }
      if (!closed) timer = window.setTimeout(read, 2200);
    }
    const clock = setInterval(() => setNow(Math.floor(Date.now()/1000)), 1000);
    read();
    return () => { closed = true; clearTimeout(timer); clearInterval(clock); };
  }, []);
  useEffect(() => {
    if (!watching || watching.status === DUEL_RESOLVED || !games) return;
    const duel = games.find(d => d.request_id === watching.request_id && d.player_a.equals(watching.player_a));
    if (duel) setWatching(duel);
    else { setLost(true); setWatching(undefined); }
  }, [games, watching]);
  const leave = () => setWatching(undefined);
  return <>
    {error && <p role="status">{l("Arena unavailable. Retrying…","Arena sin conexión. Reintentando…")}</p>}
    {watching ? <>
      <button className="btn" onClick={leave}>← {l("Other duels","Otros duelos")}</button>
      <LiveDuel duel={watching} now={now} watch busy={null} onCancel={leave} onDone={leave} onExpire={leave} onSettle={leave}/>
    </> : <div className="arc-panel">
      <h2><Radio/> MagicBlock · {l("Live arena", "Arena en vivo")}</h2>
      <p>{l("Spectator mode · read-only · Solana devnet","Modo espectador · solo lectura · Solana devnet")}</p>
      {lost && <p>{l("Slot reused. The previous result is no longer available.", "Posición reutilizada. El resultado anterior ya no está disponible.")}</p>}
      {!games && !error && <p>{l("Reading arena…", "Consultando arena…")}</p>}
      {games && !games.some(d => d.status === DUEL_RUNNING) &&
        <p>{l("No active battles. Recent results below; updating automatically.", "Sin batallas activas. Resultados recientes abajo; actualización automática.")}</p>}
      {games?.filter(d => [DUEL_RUNNING, DUEL_RESOLVED].includes(d.status)).sort((a,b) => a.status - b.status || b.start_ts - a.start_ts)
        .map(d => <button className="mission" key={String(d.request_id)} onClick={() => { setLost(false); setWatching(d); }}>
          <Eye/>{d.player_a.toBase58().slice(0,6)}… vs NEXUS · {fmtUsdc(d.stake)} cUSDC
          <b>{d.status === DUEL_RUNNING ? `${Math.max(0,d.start_ts + d.duration_s - now)} s` : l("Result","Resultado")}</b>
        </button>)}
    </div>}
  </>;
}
