# Candle Clash — Especificación del MVP

> **Nota:** esta es la especificación inicial del MVP, escrita antes de construirlo. `commit_player`
> no está implementado. El estado actual del proyecto está en el [README](README.md).

Hackathon: Solana Blitz v11 (MagicBlock) · Tema: Play the Market
Cierre: 22 dic 2026, 05:00 hora Lima (10:00 UTC) · Red: **devnet**
Requisito obligatorio: integrar Ephemeral Rollup (ER) **y/o** VRF de MagicBlock → usamos ambos.
Criterios del jurado: creatividad, profundidad técnica, qué tan bien muestra lo posible en Solana.
Pitch: máximo 3 minutos, hablado por el autor, con demo funcionando y links que funcionen.

---

## 1. Idea en una línea

Juego de cartas coleccionables donde **cada carta es un activo real (SOL, BTC, ETH, BONK…) y pelea
con el movimiento real de su precio**. Abres sobres (VRF), armas un mazo de 3 cartas, eliges LONG o
SHORT para cada una y te enfrentas en un duelo de 60 s. Gana quien haga más "daño" con el mercado real.

## 2. Por qué MagicBlock (argumento del pitch)

- **ER (10 ms, sin fees):** el duelo lee el oracle y actualiza el marcador en tiempo real; en Solana
  base sería lento y caro.
- **Pricing Oracle en el ER:** precios Pyth Lazer gratis y frescos (SOL, BTC, ETH, BONK, PEPE…).
- **VRF:** apertura de sobres y mazo del bot verificablemente aleatorios.
- **Session keys:** el jugador firma una vez; el resto de jugadas no muestra popups.
- **Commit a Solana:** colección, fichas y estadísticas quedan en la capa base (propiedad real).

## 3. Alcance por fases (construir en este orden)

**Fase 1 — núcleo (imprescindible):** duelo vs bot con precios reales.
**Fase 2 — sobres con VRF:** abrir sobres y coleccionar cartas.
**Fase 3 — si sobra tiempo:** duelo PvP entre dos jugadores, ranking, rareza basada en volatilidad
histórica, fichas como token SPL.

Si algo se complica, la Fase 1 sola ya es un MVP presentable.

## 4. Modelo de datos (Anchor)

```text
Asset ids (feeds del Pricing Oracle, leer SOLO en el ER):
  0 SOL/USD · 1 BTC/USD · 2 ETH/USD · 3 BONK/USD · 4 PEPE/USD
  (verificar direcciones de feed y exponente en pyth_lazer_list.json; NO usar el exponent de la cuenta)

Card { asset: u8, rarity: u8 /*0 común,1 rara,2 épica,3 legendaria*/, power_bps: u16 }
  power_bps por (activo, rareza): tabla POWER_BPS_TABLE en state.rs (analysis/REPORT.md);
  el puntaje usa la tabla, el power_bps guardado es solo informativo

Player PDA  seeds [b"player", authority]
  authority: Pubkey
  chips: u64                // moneda del juego (Fase 1-2). Al crear: 1000
  cards: [Card; 16], card_count: u8
  wins: u32, losses: u32, duels_played: u32
  pending_pack: bool        // VRF solicitado, esperando callback

Arena PDA   seeds [b"arena"]          // creada y delegada una vez en base
  duels: [DuelSlot; 8]                // slots fijos → no hay que crear cuentas en el ER

DuelSlot {
  status: u8   // 0 libre, 1 esperando rival, 2 en curso, 3 resuelto
  player_a: Pubkey, player_b: Pubkey  // player_b = Pubkey::default() si es vs bot
  deck_a: [Pick; 3], deck_b: [Pick; 3]
  stake: u64
  start_price: [i64; 5], start_ts: i64, duration_s: u16 (60)
  score_a: i64, score_b: i64, winner: u8
}
Pick { card_idx: u8, direction: i8 /*+1 LONG, -1 SHORT*/ }
```

## 5. Instrucciones del programa

| Instrucción | Dónde | Qué hace |
|---|---|---|
| `init_player` | base | Crea Player PDA con 1000 fichas y 3 cartas iniciales comunes (SOL, BTC, ETH). |
| `delegate_player` / `delegate_arena` | base | Delegan las PDAs al ER (`#[delegate]`). |
| `start_duel_vs_bot(picks, stake)` | ER | Bloquea stake, arma mazo del bot (VRF o semilla), guarda precios de inicio leídos del oracle. |
| `settle_duel(slot)` | ER | Si `now >= start_ts + duration`: lee precios finales, calcula puntajes, paga, actualiza stats. Lo puede llamar cualquiera (o un crank). |
| `open_pack` | ER | Cobra 100 fichas y pide VRF (`#[vrf]`, `create_request_randomness_ix_const`). |
| `open_pack_callback` | ER | `#[vrf_callback]`: genera 3 cartas con pesos de rareza 70/22/7/1 %. |
| `commit_player` | ER | Commit del Player PDA a base (usar `MagicIntentBundleBuilder`). |
| (Fase 3) `create_duel` / `join_duel` | ER | PvP: A crea con stake, B se une con el mismo stake. |

**Puntaje de cada carta:**
`move_cbps = (end - start) * 1_000_000 / start` (centésimas de bps; aritmética entera con checked ops)
`damage = move_cbps * direction * POWER_BPS_TABLE[asset][rarity] / 10000` (centésimas de punto)
Puntaje del jugador = suma de sus 3 cartas. Gana el mayor; empate → se devuelve el stake.
Pago: ganador recibe `2 * stake` (vs bot: el bot "paga" desde una reserva de la Arena).

## 6. Reglas de seguridad (del skill de MagicBlock — respetar)

- Leer feeds **solo en el ER**. Las copias en base están viejas.
- No declarar feeds como `Account<PriceUpdateV2>`: verificar dirección y owner `PriCems…`,
  decodificar con `PriceUpdateV2::try_deserialize_unchecked`.
- Exigir `posted_slot > 0`, precio > 0 y `publish_time` fresco (p. ej. ≤ 10 s).
- Exponente: tomarlo de la lista de feeds, no de la cuenta (la cuenta dice +8 y está mal).
- Sin floats en el programa; usar `checked_*`.
- VRF: usar el patrón de `rewards-delegated-vrf/anchor` (`_const` + `#[vrf_callback]`).
  **No** copiar el callback de `gachapon-example` (identidad legacy).
- Límite de commits: el commit 11 sin fee-vault falla; hacer commit solo al cerrar sesión o cada
  pocos duelos, no después de cada acción.
- Cuentas a commitear < 10 240 bytes.

## 7. Base de código

- Partir de `magicblock-examples/binary-prediction/anchor` (oracle en el ER + session keys + Vite app).
- VRF: copiar el patrón de `magicblock-examples/rewards-delegated-vrf/anchor`.
- Versiones probadas en la máquina: Solana 3.1.10, Anchor 1.0.2, Rust 1.89 (build), Node 24.
- Tests: MagicSVM (`yarn test`) — escribir un test por instrucción antes de pasar a la siguiente.

## 8. Frontend (Vite + React)

Pantallas:
1. **Inicio**: conectar wallet (Phantom, devnet) → `init_player` + delegación + crear session key.
2. **Colección**: grilla de cartas con activo, rareza y poder. Botón "Abrir sobre (100 fichas)"
   con animación de revelado.
3. **Armar duelo**: elegir 3 cartas, LONG/SHORT para cada una, stake.
4. **Duelo**: cuenta regresiva de 60 s, mini-gráfico en vivo por carta, barras de "daño" que se
   mueven con el precio, marcador A vs B. Al final: resultado y fichas ganadas.
5. **Stats** (Fase 3): victorias, % acierto LONG/SHORT, mejor activo.

Endpoints devnet: base `https://rpc.magicblock.app/devnet`, ER `https://devnet-as.magicblock.app/`
(Lima → as/us; medir latencia y elegir el menor).

## 9. Plan día por día

| Día | Fecha | Objetivo |
|---|---|---|
| 1 | Mar 15 | Crear repo `candle-clash` desde binary-prediction. Lectura de 5 feeds en el ER. Player PDA + `init_player`. Test verde. |
| 2 | Mié 16 | Arena + `start_duel_vs_bot` + `settle_duel`. Tests de puntaje (LONG/SHORT, empate, rareza). |
| 3 | Jue 17 | VRF: `open_pack` + callback. Deploy a devnet y prueba real en el ER. |
| 4 | Vie 18 | Frontend: wallet, session key, colección, armar duelo. |
| 5 | Sáb 19 | Pantalla de duelo en vivo + apertura de sobres. Flujo completo en devnet. |
| 6 | Dom 20 | Buffer para bugs. Extra: rareza por volatilidad / PvP / stats. Deploy del frontend (Vercel). |
| 7 | Lun 21 | README, video de pitch ≤ 3 min, revisar links, **enviar antes de la noche**. |

## 10. Checklist de entrega

- [ ] Programa desplegado en devnet (program id en el README)
- [ ] Frontend público funcionando
- [ ] Repo en GitHub (JeanLuka17) con README: problema, por qué Solana, por qué MagicBlock, cómo correr
- [ ] Video ≤ 3 min hablado por mí: problema → demo → por qué MagicBlock
- [ ] Formulario de Submit en build.magicblock.app (Purpose → About you → Proof of Work → Boost)
