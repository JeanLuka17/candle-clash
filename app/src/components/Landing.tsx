import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, CirclePlay, Gamepad2, Wallet, X, Zap } from "lucide-react";
import { useAnimate } from "motion/react-mini";
import { AIRDROP_SOL, FAUCET_URL, powerBps } from "../lib/config";
import { getLang, t, tr } from "../lib/i18n";
import { isMobileBrowser, phantomBrowseLink } from "../lib/phantom";
import { reducedMotion, sfx } from "../lib/fx";
import { CardView, guardians } from "./CardView";
import { Cinematic, palette } from "./Cinematic";
import { dimension } from "./Graphics";
import { nextAttack, type Shot } from "../lib/moves";
import type { Screen } from "./Arcade";

const Replay = lazy(() => import("./Replay").then(m => ({default: m.Replay})));
const LandingExplore = lazy(() => import("./LandingExplore"));
const rarity = [3, 2, 1, 2, 1];
const order = [1, 0, 2, 4, 3];
const at = (i: number) => order[(i + order.length) % order.length];

export function WalletDialog({hasPhantom, onConnect, onClose}: {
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
        <p>{es ? "Conecta Phantom para jugar en Solana Devnet. En esta red de pruebas apuestas fichas cUSDC sin valor real. Si ganas, sumas lo apostado; si pierdes, lo restas."
          : "Connect Phantom to play on Solana Devnet. On this test network you stake cUSDC chips with no cash value. Win and gain your stake; lose and give it up."}</p>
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

export type LandingActions = {
  onConnect: () => void;
  onMode: (screen: Screen) => void;
};

export function Landing({replaying, setReplaying, ...actions}: LandingActions & {
  replaying: boolean; setReplaying: (v: boolean) => void;
}) {
  const [index, setIndex] = useState(1);
  const [shot, setShot] = useState<Shot>();
  const [explore, setExplore] = useState(false);
  const below = useRef<HTMLDivElement>(null);
  const current = at(index);
  const preview = () => setShot({asset: current, variant: nextAttack(current), duration: 1800, rival: false, cards: []});
  const [fan, animate] = useAnimate<HTMLDivElement>();
  const es = getLang() === "es";
  const select = (asset: number) => {
    setIndex(order.indexOf(asset));
    sfx.deal();
  };
  useEffect(() => {
    if (explore || !below.current) return;
    if (!window.IntersectionObserver) return setExplore(true);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setExplore(true);
    }, { rootMargin: "200px" });
    observer.observe(below.current);
    return () => observer.disconnect();
  }, [explore, replaying]);
  useEffect(() => {
    if (!fan.current || reducedMotion()) return;
    const anim = animate(".showcase-card", {opacity: [0.45,1], transform: ["translateY(18px) scale(.91)", "translateY(0) scale(1)"]},
      {duration: .35, ease: [.15, .75, .3, 1]});
    return () => anim.stop();
  }, [index, replaying, animate, fan]);
  const loading = <p role="status">{es ? "Cargando…" : "Loading…"}</p>;
  if (replaying) return <Suspense fallback={loading}>
    <Replay onExit={() => { setReplaying(false); window.scrollTo(0, 0); }}/>
  </Suspense>;
  return (
    <>
      <section className="splash" id="cc-home" tabIndex={-1} style={{"--guardian": palette[current]} as CSSProperties}>
        <div className="claim">
          <span className="eyebrow"><span/>{es ? `Duelos de cartas · Combate ${dimension()}` : `Card duels · ${dimension()} combat`}</span>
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
                    onClick={offset ? () => select(asset) : preview}/>
                </div>
              </div>;
            })}
          </div>
          <div className="showcase-nav" role="group" aria-label={es ? "Cartas destacadas" : "Featured cards"}>
            <button aria-label={es ? "Anterior" : "Previous"} onClick={() => select(at(index-1))}><ChevronLeft size={19}/></button>
            <button className="try-attack" onClick={preview} disabled={!!shot}>
              <Zap size={16} fill="currentColor"/>{es ? "Ver ataque" : "See attack"} · {guardians[current]}
            </button>
            <button aria-label={es ? "Siguiente" : "Next"} onClick={() => select(at(index+1))}><ChevronRight size={19}/></button>
          </div>
        </div>
        <div className="callout">
          <p>{es ? <>Elige 3 cartas. Predice si cada precio<br/><b>↑ sube</b> o <b>↓ baja</b> y derrota a NEXUS.</> :
            <>Pick 3 cards. Predict if each price goes<br/><b>↑ up</b> or <b>↓ down</b> to beat NEXUS.</>}</p>
          <div className="launch-actions">
            <button onClick={() => actions.onMode("hub")}><Gamepad2 aria-hidden/>{es ? "Jugar gratis" : "Play free"}</button>
            <button onClick={() => {sfx.tap(); setReplaying(true); window.scrollTo(0,0);}}>
              <CirclePlay aria-hidden/>{es ? "Ver demo" : "Watch demo"}
            </button>
          </div>
          <small><i/>{es ? "Arcade sin wallet · Dólares virtuales sin valor real" : "Arcade · No wallet needed · Virtual dollars, no cash value"}</small>
        </div>
      </section>
      {explore ? <Suspense fallback={loading}>
        <LandingExplore {...actions} asset={current} select={select} preview={setShot}/>
      </Suspense> : <div ref={below} style={{minHeight: "50vh"}}/>}
      {shot && <Cinematic shot={shot} ranks={shot.previewPair ? undefined : [rarity[shot.asset]]} close={() => setShot(undefined)}/>}
    </>
  );
}
