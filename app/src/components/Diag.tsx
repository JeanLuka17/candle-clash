// Hidden diagnostic page (/?diag=1) to tell a Phantom "Request blocked" caused
// by the domain from one caused by a transaction's shape. Each button asks
// Phantom to sign ONE thing. Nothing is sent: a signed transaction is only
// checked with a simulation that verifies signatures (sigVerify: true).
import { useState } from "react";
import { PublicKey, Transaction, TransactionInstruction, VersionedTransaction } from "@solana/web3.js";
import { base, prepare } from "../lib/chain";
import { getPhantom } from "../lib/phantom";
import { createSessionIx } from "../lib/session";

const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

type Line = { at: string; text: string; tone: "ok" | "err" | "info" };

export function Diag() {
  const phantom = getPhantom();
  const [wallet, setWallet] = useState<PublicKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const log = (text: string, tone: Line["tone"] = "info") =>
    setLines((l) => [{ at: new Date().toLocaleTimeString(), text, tone }, ...l]);

  const run = async (name: string, fn: (w: PublicKey) => Promise<string>) => {
    if (!phantom) return log("Phantom no está inyectado en esta página", "err");
    setBusy(true);
    try {
      const w = wallet ?? (await phantom.connect()).publicKey;
      setWallet(w);
      log(`${name}: pidiendo firma a Phantom…`);
      log(`${name}: ${await fn(w)}`, "ok");
    } catch (e) {
      log(`${name}: RECHAZADO / ERROR: ${e instanceof Error ? e.message : String(e)}`, "err");
    } finally {
      setBusy(false);
    }
  };

  /** Simulates the signed transaction with signature verification; nothing is sent. */
  const verify = async (tx: Transaction) => {
    const sim = await base.simulateTransaction(VersionedTransaction.deserialize(tx.serialize()), {
      sigVerify: true,
      commitment: "confirmed",
    });
    return sim.value.err ? `firmada, pero la simulación con firmas falla: ${JSON.stringify(sim.value.err)}` : "firmada; firmas válidas (simulación con sigVerify: true OK). No se envió.";
  };

  const signMessage = () =>
    run("1) signMessage", async (w) => {
      if (!phantom?.signMessage) throw new Error("este Phantom no expone signMessage");
      const text = `Candle Clash diagnóstico ${new Date().toISOString()}`;
      const { signature } = await phantom.signMessage(new TextEncoder().encode(text), "utf8");
      return `firmado (${signature.length} bytes) por ${w.toBase58().slice(0, 6)}…: "${text}"`;
    });

  const memo = () =>
    run("2) Memo, 1 firmante", async (w) => {
      const ix = new TransactionInstruction({
        programId: MEMO_PROGRAM,
        keys: [{ pubkey: w, isSigner: true, isWritable: false }],
        data: Buffer.from("Candle Clash diag", "utf8"),
      });
      const p = await prepare(w, [ix]);
      if (!p.sim.ok) throw new Error(`no simula sin firmar: ${JSON.stringify(p.sim.err)}`);
      log(`2) Memo: simulada sin firmar OK (${p.sim.units} CU), firmantes: ${p.tx.compileMessage().header.numRequiredSignatures}`);
      return verify(await phantom!.signTransaction(p.tx));
    });

  const session = () =>
    run("3) create_session_v2", async (w) => {
      const { ix, session: s } = createSessionIx(w);
      const p = await prepare(w, [ix]);
      if (!p.sim.ok) throw new Error(`no simula sin firmar: ${JSON.stringify(p.sim.err)}`);
      log(`3) create_session_v2: simulada sin firmar OK (${p.sim.units} CU), firmantes: ${p.tx.compileMessage().header.numRequiredSignatures} (wallet primero)`);
      const signed = await phantom!.signTransaction(p.tx);
      signed.partialSign(s.keypair); // the session key signs after the wallet
      return verify(signed);
    });

  return (
    <div className="app">
      <section className="panel diag">
        <h2>Diagnóstico de Phantom</h2>
        <p className="muted small">
          Cada botón pide a Phantom firmar UNA cosa. No se envía ninguna transacción (solo se verifica la firma
          con una simulación). Red: devnet.
        </p>
        <p className="small">
          Phantom: {phantom ? "inyectado" : "NO inyectado"} · Wallet: {wallet ? wallet.toBase58() : "sin conectar"}
          <br />
          <span className="muted">{navigator.userAgent}</span>
        </p>
        <div className="diag__buttons">
          <button className="btn btn--primary" disabled={busy || !phantom} onClick={signMessage}>
            1) signMessage (texto, sin transacción)
          </button>
          <button className="btn btn--primary" disabled={busy || !phantom} onClick={memo}>
            2) Transacción Memo, 1 firmante, 0 SOL
          </button>
          <button className="btn btn--primary" disabled={busy || !phantom} onClick={session}>
            3) Solo create_session_v2 (wallet + session key)
          </button>
        </div>
        <ul className="diag__log">
          {lines.map((l, i) => (
            <li key={i} className={`is-${l.tone}`}>
              <span className="muted">{l.at}</span> {l.text}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
