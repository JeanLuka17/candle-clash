import { useState } from "react";
import { CardView } from "./CardView";
import { MAX_CARDS, PACK_PRICE, PACK_SIZE, VRF_TIMEOUT_S } from "../lib/config";
import type { Card, Player } from "../lib/game";

type Props = {
  player: Player;
  busy: string | null;
  now: number;
  onOpenPack: () => Promise<Card[] | null>;
  onCancelPack: () => void;
};

export function Collection({ player, busy, now, onOpenPack, onCancelPack }: Props) {
  const [reveal, setReveal] = useState<Card[] | null>(null);
  const [flipped, setFlipped] = useState(0);

  const full = player.card_count + PACK_SIZE > MAX_CARDS;
  const poor = player.chips < BigInt(PACK_PRICE);
  const packWaitS = now - player.pack_requested_at;
  const opening = busy === "pack";

  const open = async () => {
    const cards = await onOpenPack();
    if (!cards) return;
    setFlipped(0);
    setReveal(cards);
    cards.forEach((_, i) => setTimeout(() => setFlipped((f) => Math.max(f, i + 1)), 700 + i * 650));
  };

  return (
    <section className="panel">
      <div className="panel__head">
        <div>
          <h2>Colección</h2>
          <p className="muted">
            {player.card_count}/{MAX_CARDS} cartas · el poder multiplica el movimiento del precio en el duelo
          </p>
        </div>
        <div className="pack-actions">
          <button className="btn btn--primary" onClick={open} disabled={!!busy || full || poor || player.pending_pack}>
            {opening ? "Abriendo… (VRF)" : `Abrir sobre · ${PACK_PRICE} fichas`}
          </button>
          {full && <span className="hint">Colección llena</span>}
          {!full && poor && <span className="hint">Fichas insuficientes</span>}
        </div>
      </div>

      {player.pending_pack && !opening && (
        <div className="notice">
          Hay un sobre esperando el callback VRF ({Math.max(0, packWaitS)} s).
          {packWaitS >= VRF_TIMEOUT_S ? (
            <button className="btn btn--ghost" onClick={onCancelPack} disabled={!!busy}>
              Reembolsar {PACK_PRICE} fichas
            </button>
          ) : (
            <span className="muted"> Podrás reembolsarlo a los {VRF_TIMEOUT_S} s.</span>
          )}
        </div>
      )}

      <div className="grid">
        {player.cards.map((c, i) => (
          <CardView key={i} card={c} />
        ))}
        {Array.from({ length: MAX_CARDS - player.card_count }, (_, i) => (
          <div key={`e${i}`} className="card-slot" />
        ))}
      </div>

      {reveal && (
        <div className="modal" role="dialog" aria-label="Sobre abierto">
          <div className="modal__box reveal">
            <h3>¡Sobre abierto!</h3>
            <p className="muted">Rareza decidida por VRF de MagicBlock: 70 / 22 / 7 / 1 %</p>
            <div className="reveal__cards">
              {reveal.map((c, i) => (
                <div key={i} className={`reveal__slot ${i < flipped ? "is-shown" : ""}`}>
                  <CardView card={c} faceDown={i >= flipped} />
                </div>
              ))}
            </div>
            <button
              className="btn btn--primary"
              onClick={() => (flipped < reveal.length ? setFlipped(reveal.length) : setReveal(null))}
            >
              {flipped < reveal.length ? "Revelar todo" : "A la colección"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
