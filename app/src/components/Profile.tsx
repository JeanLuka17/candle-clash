import { Award, CheckCircle2, Flame, Lock, Target, Trophy } from "lucide-react";
import { ASSETS } from "../lib/config";
import { explorerTx } from "../lib/chain";
import { numLocale } from "../lib/i18n";
import { fmtPts } from "../lib/prices";
import { today, type Profile as Stats } from "../lib/progress";
import { signedChips, virtualDollars } from "../lib/rewards";
import { guardians, local as l } from "./CardView";
import { avatarUrl, badges, modeName, useProfile } from "./ProfileContext";
import { skillName } from "./TacticsConsole";
import { fighters } from "./FighterStage";

export function Profile() {
  const { profile: p, update } = useProfile();
  const edit = (values: Partial<Stats>) => update(prev => ({...prev, ...values}));
  const uses = p.stats.reduce((sum, s) => sum + s.uses, 0);
  const hits = p.stats.reduce((sum, s) => sum + s.hits, 0);
  const favorite = p.stats.reduce((best, s, i) => s.uses > p.stats[best].uses ? i : best, 0);
  const achievements = [
    l("Win a duel", "Gana un duelo"), l("Win five in a row", "Gana cinco seguidos"),
    l("Three positive cards", "Tres cartas positivas"), l("Win after trailing in the last 10 s", "Remonta en los últimos 10 s"),
    l("Win with three SHORTs", "Gana con tres SHORT"), l("Own all five guardians", "Colecciona los cinco guardianes"),
  ];
  const missions = [
    l("Win using SHORT", "Gana usando SHORT"), achievements[2],
    l("Play three different assets", "Usa tres activos distintos"), achievements[3],
  ];
  return <section className="profile-grid">
    <div className="arc-panel bio">
      <div className="arc-row">
        <img className={p.glow ? "avatar halo" : "avatar"} src={avatarUrl(p.avatar)} alt=""/>
        <div>
          <small>{l("Level", "Nivel")} {1 + Math.floor(p.xp / 250)} · {badges[p.title] ?? "Rookie"}</small>
          <input aria-label={l("Nickname", "Apodo")} placeholder={l("Your nickname", "Tu apodo")} value={p.alias}
            maxLength={18} onChange={e => edit({alias: e.target.value})}/>
        </div>
      </div>
      <progress aria-label="XP" value={p.xp % 250} max={250}/> {p.xp % 250} / 250 XP
      <p>{l("Local progress on this device. Arcade + live matches. Demo and lessons excluded.", "Progreso local en este dispositivo. Arcade y duelos en vivo. La demo y el tutorial no cuentan.")}</p>
      <div className="arcade-terms">{l("Arcade · virtual net", "Arcade · neto virtual")}
        <b className={p.arcadeNet < 0 ? "neg" : "pos"}>{virtualDollars(p.arcadeNet)}</b>
      </div>
      <small>{l("Simulated dollars. No cash value.", "Dólares simulados. Sin valor real.")}</small>
      <div className="profile-stats">
        <span><Trophy/>{p.wins}/{p.played} {l("won", "ganados")}</span>
        <span><Flame/>{l("Streak", "Racha")} {p.streak} · {l("best", "récord")} {p.best}</span>
        <span><Target/>{uses ? `${Math.round(100 * hits / uses)}%` : "—"} {l("accuracy", "aciertos")}</span>
        <span><Award/>{uses ? guardians[favorite] : "—"}</span>
      </div>
      <h3>{l("Avatar · unlock with XP", "Avatar · desbloquea con XP")}</h3>
      <div className="avatar-menu">{guardians.map((g, i) =>
        <button key={g} aria-label={g} aria-pressed={p.avatar === i} disabled={p.xp < i * 100} onClick={() => edit({avatar:i})}>
          <img src={avatarUrl(i)} alt=""/>{p.xp < i * 100 ? `${i * 100} XP` : g}
        </button>)}</div>
      <h3>{l("Boss trophies","Trofeos de jefes")} · {p.trophies.length}/6</h3>
      <p>{l("Defeat a special rival in Arcade → Bosses to unlock their avatar.", "Derrota a un rival especial en Arcade → Jefes para desbloquear su avatar.")}</p>
      <div className="fighter-trophies">{fighters.slice(6).map((g,i) => {
        const n = i+6, unlocked = p.trophies.includes(n);
        return <button key={g} disabled={!unlocked} aria-pressed={p.avatar===n} onClick={()=>edit({avatar:n})}>
          <img src={avatarUrl(n)} alt=""/>{!unlocked && <Lock size={12}/>} {g}
        </button>;
      })}</div>
      <label><input type="checkbox" checked={p.glow} disabled={!p.badges[0]} onChange={e => edit({glow:e.target.checked})}/>
        {l("Neon frame + sparks · First Blood", "Marco neón y chispas · First Blood")}</label>
    </div>
    <div className="arc-panel">
      <h3>{l("Daily missions", "Misiones diarias")} · UTC</h3>
      {missions.map((m, i) => <div className="mission" key={i}>
        {p.day === today() && p.missions[i] ? <CheckCircle2 className="pos"/> : <Target/>}{m}<b>+40 XP</b>
      </div>)}
      <h3>{l("Achievements · equip a title", "Logros · equipa un título")}</h3>
      {badges.map((name, i) => <button className="mission" key={name} disabled={!p.badges[i]} aria-pressed={p.title === i}
        onClick={() => edit({title:p.title === i ? -1 : i})}>
        {p.badges[i] ? <Award/> : <Lock/>}<span>{name}<small>{achievements[i]}</small></span>
      </button>)}
    </div>
    <div className="arc-panel">
      <h3>{l("Card performance", "Rendimiento por carta")}</h3>
      <p>{l("Uses · positive scores · net points", "Usos · puntajes positivos · puntos netos")}</p>
      {p.stats.map((s, i) => <div className="mission" key={i}>
        <img src={avatarUrl(i)} alt=""/>{guardians[i]}<b>{s.uses} · {s.hits} · {fmtPts(BigInt(s.points))}</b>
      </div>)}
    </div>
    <div className="arc-panel history">
      <h3>{l("Recent matches", "Partidas recientes")}</h3>
      {!p.history.length && <p>{l("Play in Arcade to start your record.", "Juega en Arcade para empezar tu historial.")}</p>}
      {p.history.map(m => <details key={m.id}>
        <summary>{modeName(m.mode)} · {new Date(m.at).toLocaleDateString(numLocale())}
          <b className={m.a > m.b ? "pos" : m.a < m.b ? "neg" : ""}>
            {m.virtualNet !== undefined ? `${virtualDollars(m.virtualNet)} · virtual`
              : m.chipNet !== undefined ? `${signedChips(BigInt(m.chipNet))} cUSDC · devnet`
              : `${fmtPts(BigInt(m.a))} vs ${fmtPts(BigInt(m.b))}`}
          </b>
        </summary>
        <div>{fmtPts(BigInt(m.a))} vs {fmtPts(BigInt(m.b))} pts</div>
        {m.deck.map((c,i) => <div key={i}>{ASSETS[c.asset]} {c.direction === 1 ? "▲ LONG" : "▼ SHORT"} · {m.damage ? fmtPts(BigInt(m.damage[i])) : "—"}
          {m.moves?.filter(move => move.index === i).map(move => <small key={`${move.frame}:${move.kind}`}>
            {" · "}{move.frame}s {skillName(move.kind)}
          </small>)}
        </div>)}
        {m.sig && <a href={explorerTx(m.sig,"er")} target="_blank" rel="noreferrer">{l("Settlement", "Liquidación")} ↗</a>}
      </details>)}
    </div>
  </section>;
}
