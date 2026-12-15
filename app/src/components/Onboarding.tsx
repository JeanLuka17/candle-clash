import type { PublicKey } from "@solana/web3.js";
import type { BaseState } from "../lib/game";
import { MIN_SOL } from "../lib/config";
import { FundsCheck } from "./FundsCheck";

type Props = {
  wallet: PublicKey;
  baseState: BaseState;
  hasPlayerOnEr: boolean;
  solBalance: number | null;
  busy: boolean;
  airdropBusy: boolean;
  airdropError: string | null;
  onEnter: () => void;
  onAirdrop: () => void;
};

export function Onboarding(p: Props) {
  const { baseState, hasPlayerOnEr, solBalance, busy, onEnter } = p;
  const steps = [
    { done: baseState !== "missing", text: "Crear tu jugador: 1000 fichas y 3 cartas iniciales (init_player)" },
    {
      done: baseState === "delegated",
      text: "Delegarlo al Ephemeral Rollup de MagicBlock para jugar en tiempo real (delegate_player)",
    },
    { done: false, text: "Autorizar una session key por 24 h: no vuelves a firmar con Phantom" },
  ];
  // A returning player renewing the session needs far less than a new one, but
  // the session top-up alone is 0,005 SOL: keep one threshold.
  const lowSol = solBalance !== null && solBalance < MIN_SOL;
  return (
    <section className="panel onboarding">
      <h2>{baseState === "delegated" ? "Renueva tu sesión" : "Entra a la arena"}</h2>
      <p className="muted">
        {baseState === "delegated"
          ? "Tu sesión venció o es de otro navegador. Una firma y sigues jugando."
          : "Todo va en una sola transacción: firmas una vez y listo."}
      </p>
      {lowSol && (
        <FundsCheck
          wallet={p.wallet}
          solBalance={solBalance}
          airdropBusy={p.airdropBusy}
          airdropError={p.airdropError}
          onAirdrop={p.onAirdrop}
        />
      )}
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? "is-done" : ""}>
            <span className="steps__dot">{s.done ? "✓" : i + 1}</span>
            {s.text}
          </li>
        ))}
      </ol>
      {baseState === "delegated" && !hasPlayerOnEr && (
        <p className="muted">Esperando a que el ER clone tu jugador…</p>
      )}
      <button className="btn btn--primary btn--lg" onClick={onEnter} disabled={busy || lowSol || solBalance === null}>
        {busy ? "Firmando y confirmando…" : baseState === "delegated" ? "Firmar sesión" : "Firmar y entrar"}
      </button>
      {!lowSol && solBalance !== null && (
        <p className="muted small">
          Saldo en devnet: {solBalance.toLocaleString("es", { minimumFractionDigits: 4, maximumFractionDigits: 4 })} SOL. Si Phantom avisa que la transacción podría fallar, revisa que
          esté en Solana Devnet.
        </p>
      )}
    </section>
  );
}
