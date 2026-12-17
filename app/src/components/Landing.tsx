import { useEffect, useRef, useState } from "react";
import { Activity, ChevronLeft, ChevronRight, CirclePlay, Radio, Swords, Wallet, X } from "lucide-react";
import { useAnimate } from "motion/react-mini";
import { AIRDROP_SOL, ASSETS, FAUCET_URL, powerBps } from "../lib/config";
import { getLang, t, tr } from "../lib/i18n";
import { isMobileBrowser, phantomBrowseLink } from "../lib/phantom";
import { reducedMotion, sfx } from "../lib/fx";
import { fetchPrices, fmtPrice, MAX_QUOTE_AGE_S } from "../lib/prices";
import samples from "../data/replay.json";
import { CardView, guardians } from "./CardView";
import { Replay } from "./Replay";

const rarity = [3, 2, 1, 2, 1];
const order = [1, 0, 2, 4, 3];
const at = (i: number) => order[(i + order.length) % order.length];

function WalletDialog({hasPhantom, onConnect, onClose}: {
  hasPhantom: boolean; onConnect: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mobile = isMobileBrowser();
  const es = getLang() === "es";
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="enter-title" className="join hero" onCancel={onClose}
      onClick={e => {if (e.target === dialog.current) onClose();}}>
      <div>
        <button className="join-close" aria-label={t("common.close")} onClick={onClose}><X /></button>
        <Wallet size={32} color="var(--accent)" />
        <h2 id="enter-title">{hasPhantom ? t("hero.connect") : mobile ? t("noPhantom.titleMobile") : t("noPhantom.title")}</h2>
        {hasPhantom ? <>
          <p className="quickstart__time">{t("quick.title")}</p>
          <ol className="quickstart">
            <li><span>{tr("quick.1")}</span></li>
            <li><span>{tr("quick.2", { n: AIRDROP_SOL, faucet: <a href={FAUCET_URL} target="_blank" rel="noreferrer">faucet.solana.com</a> })}</span></li>
            <li><span>{tr("quick.3")}</span></li>
          </ol>
          <button className="btn btn--primary btn--lg" onClick={() => {onClose(); onConnect();}}>{t("hero.connect")}</button>
        </> : mobile ? <>
          <p>{t("noPhantom.bodyMobile")}</p>
          <a className="btn btn--primary btn--lg" href={phantomBrowseLink(location.href)}>{t("noPhantom.open")}</a>
        </> : <>
          <p>{tr("noPhantom.body", {phantom: "Phantom"})}</p>
          <a className="btn btn--primary btn--lg" href="https://phantom.app/download" target="_blank" rel="noreferrer">{es ? "Instalar Phantom" : "Install Phantom"}</a>
          <p>{tr("noPhantom.otherDevice", {link: <a href={phantomBrowseLink(location.href)}>{t("noPhantom.open")}</a>})}</p>
        </>}
      </div>
    </dialog>
  );
}

function Market({selected, onSelect}: {selected: number; onSelect: (id: number) => void}) {
  const es = getLang() === "es";
  const [ticks, setTicks] = useState<bigint[][]>([]);
  useEffect(() => {
    let stopped = false;
    let timer: number;
    let expiry: number;
    const refresh = async () => {
      if (!document.hidden) {
        const tick = await fetchPrices().catch(() => null);
        if (stopped) return;
        clearTimeout(expiry);
        if (tick) {
          setTicks(prev => [...prev.slice(-29), tick.prices]);
          // A stalled RPC must not leave an old quote labelled "Live".
          const age = Math.max(0, Date.now() - tick.publishTime * 1000);
          expiry = window.setTimeout(() => setTicks([]), MAX_QUOTE_AGE_S * 1000 - age);
        } else setTicks([]);
      }
      timer = window.setTimeout(refresh, 5000);
    };
    const start = window.setTimeout(refresh, 100);
    return () => { stopped = true; clearTimeout(start); clearTimeout(timer); clearTimeout(expiry); };
  }, []);
  const live = !!ticks.length;
  const data = live ? ticks : samples.slice(-30);
  return (
    <section className="market" aria-labelledby="market-title">
      <header>
        <h2 id="market-title"><Activity size={19}/>{es ? "Pulso del mercado" : "Market pulse"}</h2>
        <span>{live ? <><Radio size={14}/> {es ? "En vivo" : "Live"} · MagicBlock</> :
          es ? "Precios históricos · Demo" : "Historical prices · Demo"}</span>
      </header>
      <div className="market-grid">
        {ASSETS.map((asset, i) => {
          const values = data.map(row => Number(row[i]));
          const low = Math.min(...values), range = Math.max(...values) - low;
          const points = values.map((p,j) => `${(j*100/Math.max(1, values.length-1)).toFixed(1)},${range ? (29 - (p-low)*26/range).toFixed(1) : 16}`).join(" ");
          return <button key={asset} aria-pressed={selected === i} onClick={() => onSelect(i)} title={guardians[i]}>
            <img src={`/art/${asset.toLowerCase()}.webp`} alt="" width={42} height={42} />
            <span><b>{asset}</b><small>${fmtPrice(BigInt(data[data.length - 1][i]),i)}</small></span>
            <svg aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none" className={values[values.length-1] >= values[0] ? "pos" : "neg"}>
              {values.length > 1 ? <polyline points={points} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/> :
                <circle cx="50" cy="16" r="3" fill="var(--muted)" />}
            </svg>
          </button>;
        })}
      </div>
    </section>
  );
}

export function Landing({hasPhantom, onConnect, replaying, setReplaying}: {
  hasPhantom: boolean; onConnect: () => void; replaying: boolean; setReplaying: (v: boolean) => void;
}) {
  const [join, setJoin] = useState(false);
  const [index, setIndex] = useState(1);
  const [fan, animate] = useAnimate<HTMLDivElement>();
  const es = getLang() === "es";
  const select = (asset: number) => {
    setIndex(order.indexOf(asset));
    sfx.deal();
  };
  useEffect(() => {
    if (!fan.current || reducedMotion()) return;
    const anim = animate(".showcase-card", {opacity: [0.45,1], transform: ["translateY(18px) scale(.91)", "translateY(0) scale(1)"]},
      {duration: .35, ease: [.15, .75, .3, 1]});
    return () => anim.stop();
  }, [index, replaying, animate, fan]);
  if (replaying) return <Replay onExit={() => setReplaying(false)} />;
  return (
    <>
      <section className="splash">
        <div className="claim">
          <span className="eyebrow"><span/>{es ? "Duelos con precios reales" : "Live market card duels"}</span>
          <h2 translate="no" aria-label="Candle Clash">Candle <em>Clash</em></h2>
        </div>
        <div className="showcase" ref={fan}>
          <div className="orbit" aria-hidden="true"/>
          <div className="fan">
            {[-1, 1, 0].map(offset => {
              const asset = at(index+offset);
              const card = {asset, rarity: rarity[asset]};
              return <div key={offset} className={`fan-slot fan-${offset+1}`}>
                <div className="showcase-card">
                  <CardView card={{...card, power_bps: powerBps(card)}}
                    onClick={() => select(offset ? asset : at(index+1))}/>
                </div>
              </div>;
            })}
          </div>
          <div className="showcase-nav">
            <button aria-label={es ? "Anterior" : "Previous"} onClick={() => select(at(index-1))}><ChevronLeft size={19}/></button>
            {order.map((id, i) => <button className="pip" key={id} aria-label={guardians[id]} aria-pressed={index===i} onClick={() => select(id)} />)}
            <button aria-label={es ? "Siguiente" : "Next"} onClick={() => select(at(index+1))}><ChevronRight size={19}/></button>
          </div>
        </div>
        <div className="callout">
          <p>{es ? <>Elige tres cartas. Predice el mercado.<br/>Vence a NEXUS en <b>60 segundos.</b></> :
            <>Pick three cards. Call the market.<br/>Beat NEXUS in <b>60 seconds.</b></>}</p>
          <div className="launch-actions">
            <button onClick={() => {sfx.tap(); setJoin(true);}}><Swords aria-hidden />{es ? "Jugar ahora" : "Play now"}</button>
            <button onClick={() => {sfx.tap(); setReplaying(true); window.scrollTo(0,0);}}><CirclePlay aria-hidden/>{es ? "Ver demo" : "Watch demo"}</button>
          </div>
          <small><i/>{es ? "Gratis" : "Free to play"} <span>•</span> Solana Devnet <span>•</span> {es ? "cUSDC de prueba" : "Test cUSDC"}</small>
        </div>
      </section>
      <Market selected={at(index)} onSelect={select}/>
      {join && <WalletDialog hasPhantom={hasPhantom} onClose={() => setJoin(false)} onConnect={onConnect}/>}
    </>
  );
}
