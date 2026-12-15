import type { BaseState } from "../lib/game";

type Props = {
  baseState: BaseState;
  hasPlayerOnEr: boolean;
  solBalance: number | null;
  busy: boolean;
  onEnter: () => void;
};

const MIN_SOL = 0.02;

export function Onboarding({ baseState, hasPlayerOnEr, solBalance, busy, onEnter }: Props) {
  const steps = [
    { done: baseState !== "missing", text: "Crear tu jugador: 1000 fichas y 3 cartas iniciales (init_player)" },
    {
      done: baseState === "delegated",
      text: "Delegarlo al Ephemeral Rollup de MagicBlock para jugar en tiempo real (delegate_player)",
    },
    { done: false, text: "Autorizar una session key por 24 h: no vuelves a firmar con Phantom" },
  ];
  const lowSol = solBalance !== null && solBalance < MIN_SOL;
  return (
    <section className="panel onboarding">
      <h2>{baseState === "delegated" ? "Renueva tu sesión" : "Entra a la arena"}</h2>
      <p className="muted">
        {baseState === "delegated"
          ? "Tu sesión venció o es de otro navegador. Una firma y sigues jugando."
          : "Todo va en una sola transacción: firmas una vez y listo."}
      </p>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? "is-done" : ""}>
            <span className="steps__dot">{s.done ? "✓" : i + 1}</span>
            {s.text}
          </li>
        ))}
      </ol>
      {lowSol && (
        <p className="warn">
          Tienes {solBalance?.toFixed(4)} SOL en devnet; hacen falta unos {MIN_SOL}. Pide SOL en{" "}
          <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
            faucet.solana.com
          </a>
          .
        </p>
      )}
      {baseState === "delegated" && !hasPlayerOnEr && (
        <p className="muted">Esperando a que el ER clone tu jugador…</p>
      )}
      <button className="btn btn--primary btn--lg" onClick={onEnter} disabled={busy || lowSol}>
        {busy ? "Firmando y confirmando…" : baseState === "delegated" ? "Firmar sesión" : "Firmar y entrar"}
      </button>
    </section>
  );
}
