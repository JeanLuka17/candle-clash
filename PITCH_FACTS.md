# Candle Clash — datos para el pitch

Solo datos medidos o comprobables, con su fuente. No es un guion.
**Programa: `3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6`** en devnet, el que usa
https://candle-clash-two.vercel.app.

**Medido el 17 dic 2026 con el programa actual** (upgrade del slot 534 089 250, 14:25 UTC), salvo donde se
indica otra fecha. Muestra: los 4 duelos jugados desde entonces (20 a 23) y un recorrido completo con un
jugador nuevo, `5ce6mfmZ…` (`app/scripts/smoke-devnet.mjs`). Es una muestra pequeña: los rangos son mínimo y
máximo vistos, no garantías. Las latencias de cliente salen de una sola ubicación de red.

Explorer del ER: `https://explorer.solana.com/tx/<firma>?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F`.
Explorer de base: `https://explorer.solana.com/tx/<firma>?cluster=devnet`.

## Velocidad

| Dato | Valor | Fuente / cómo verificarlo |
|---|---|---|
| Ritmo del Ephemeral Rollup | **~99 slots/s (~10 ms por slot)** | `getSlot` durante 30 s: 98,8. Base devnet: 4,15 slots/s (~240 ms) |
| Callback VRF on-chain (duelo) | **19 a 27 slots del ER tras la solicitud (~190–270 ms)** | 4 duelos. Ej.: `5QcJPgFz…` → `3We9WrTU…` (26 slots) |
| Callback VRF visto por el cliente | 1,5 s (sobre), 1,6 s (duelo) | 2 smoke tests; incluye confirmación y sondeo cada 500 ms |
| Liquidación automática | **0 s después del final** | 23 de 23 duelos de `3G3C`: blockTime del settle = inicio + 60 s. Ej.: `3rsxmegD…` |
| Lectura de los 5 precios del oracle | **mediana 317 ms, p95 318 ms, 0 fallos en 30 lecturas** | 1 por segundo, una sola llamada `getMultipleAccountsInfo` |
| Frescura del precio en el ER | edad mediana 0,76 s, p95 0,77 s | `publish_time` contra el reloj local, misma medición |
| Depósito wallet → mesa | saldo en el ER **4,2–4,8 s** después de enviar | 2 smoke tests. Ej.: `uySJHs9t…` |
| Retiro mesa → wallet | **2,9–4,1 s** desde que se envía el retiro de base | 2 smoke tests. Ej.: `5qD6Pt7m…`. No incluye `cash_out` en el ER ni el tiempo de firmar |
| Airdrop de 1 SOL de devnet | 2,1 s | 1 prueba. El 15 dic: 1,5–2,7 s en 3 pruebas |

## Costo

| Dato | Valor | Fuente |
|---|---|---|
| Entrar (jugador nuevo, con 100 cUSDC en la mesa) | **0,0183 SOL** en total | Δ del pagador en las 4 transacciones de abajo |
| … crear jugador | 0,00071 SOL | `3NJ5zDLy…` |
| … delegarlo al ER | 0,00315 SOL | `4RcktVWV…` |
| … session key de 24 h | 0,00571 SOL, de los que 0,005 quedan en la key y vuelven al renovar | `zzhe4YH5…` |
| … faucet + cuenta de juego + depósito | 0,00877 SOL | `uySJHs9t…` |
| Sobre, duelo, venta de carta y `cash_out` | **0 SOL** | fee 0 y Δ 0 del pagador en todas las transacciones del ER medidas |
| Primer retiro | 0,0069 SOL (0,0039 abrir su cuenta en el ER, una sola vez + 0,0030 retirar) | `3nPYTH3R…`, `5qD6Pt7m…` |
| Retiros siguientes | 0,0030 SOL | `5qD6Pt7m…` |
| Recorrido completo: entrar, sobre, duelo, venta y retiro | **0,0252 SOL** | saldo de `5ce6mfmZ…`: 1 → 0,9748 SOL |
| Por duelo, para el operador | 19 872 lamports de renta del crank, retenidos en la Arena (recuperables; falta la instrucción) | Δ de la Arena en `3We9WrTU…` |
| Programa desplegado | 511 544 bytes, renta 1,3177 SOL (recuperable si se cierra) | `solana program show 3G3C…` |
| Último upgrade | 0,0199 SOL + 0,0007 del IDL | PROGRESS.md, 17 dic |

## Cómputo (CU por transacción completa)

| Instrucción | CU | Muestra |
|---|---|---|
| `open_pack` | 74 379–81 903 | 2 |
| `open_pack_callback` (VRF, 3 cartas) | 56 190–63 960 | 2 |
| `start_duel_vs_bot` | 73 996–85 997 | 4 |
| `bot_deck_callback` (VRF + precios de inicio + crear crank) | 92 856–112 318 | 4 |
| `crank_settle_duel` que liquida (precios finales, puntaje, pago) | 66 630–69 680 | 4 |
| `crank_settle_duel` sin nada que hacer | 50 307–55 003 | 296 |
| `sell_card` | 39 691–44 188 | 2 |
| `cash_out` | 19 570–27 061 | 2 |
| Entrar, en base: crear / delegar / sesión / faucet + depósito | 9 856 / 55 679 / 14 553 / 164 972 | 1 |
| Retirar, en base: abrir cuenta / retirar | 40 301 / 86 940 | 1 |

Todas por debajo de 200 000 CU. Los callbacks incluyen el programa VRF que los invoca.
Fuente: `computeUnitsConsumed` de cada transacción.

## Uso real en devnet

- **23 duelos contra el bot** en `3G3C` (ids 1–23, 15–17 dic) y 7 jugadores, incluidas nuestras cuentas de prueba.
  La versión anterior con fichas (`5jyX…`) tuvo otros 11.
- Desde el último upgrade, 316 transacciones en la Arena y 2 fallidas, **ninguna de un jugador ni de Candle
  Clash**: son reenvíos del oráculo VRF que su propio programa rechaza (`0x1`) antes de invocarnos.

## Incidente del oracle (17 dic) y bandas de precio

- MagicBlock actualizó su programa oracle en devnet a las 13:44:20 y 14:06:13 UTC. En el ER, BONK y PEPE llegaron
  **100 veces más pequeños** (vistos desde las 13:55) hasta que cargó la segunda versión, a las 14:07:35.
- El cambio cayó en pleno duelo 19: BONK pasó de `191` a `19129` (+9915 %). Pyth había firmado el valor correcto
  (19117 × 10⁻¹⁰). Inicio `3eVZRzNZ…`, liquidación `5ERd6rt7…`.
- El pago fue correcto: con la escala buena ganaba el mismo lado (28,67 puntos contra 23,91 como máximo del bot).
  Los duelos 17 y 18, de prueba, también usaron precios mal escalados.
- Arreglo en producción el mismo día: **banda de precio por activo** (~1/10 a 10 veces el precio) y **movimiento máximo
  de 5 %** por duelo. Fuera de eso el duelo se anula y se devuelve la apuesta.
- Máximo movimiento en 60 s de nuestras muestras del ER: 0,42 %. 8 tests nuevos, con los precios reales del incidente.
- La anulación está probada en tests, todavía no ha ocurrido en devnet.

## Balance por volatilidad (`analysis/REPORT.md`)

- **200 000 duelos simulados por tabla y por fuente de datos** (5 tablas × 2 fuentes = 2 000 000,
  semilla fija, misma aritmética entera que `duel.rs`). Reproducible: `python3 analysis/volatility.py --offline`.
- Datos: CoinGecko 30 d y 90 d por hora, 1 d cada 5 min, y el oracle del ER grabado a 1 Hz
  (25 min activos: 1 439 ventanas de 60 s; 20 min tranquilos: 1 139 ventanas).
- Movimiento medio en 60 s, ER real: SOL 6,41 bps, BTC 6,87, ETH 6,99, BONK 9,84, PEPE 9,19.
- Poder común resultante: SOL ×1,44, BTC ×1,42, ETH ×1,40, BONK ×1,04, PEPE ×1,00.
- **% de duelos que decide cada carta (ventanas reales del ER): 22,0–31,9 % con poder uniforme →
  25,8–28,4 % con la tabla** (dispersión 9,8 → 2,6 puntos porcentuales). Con 30 d: 22,8–35,8 % → 26,2–30,6 %.
- Precisión en centésimas de bps: cartas con 0 de daño 7–15 % → 0–4 %; empates 3,9–4,8 % → 1,3 %
  (piso estructural: mismos 3 activos y direcciones, 1/10 × 1/8 ≈ 1,25 %).

## Seguridad de los cUSDC

El saldo en la mesa está en una **cuenta de juego**, el ATA de cUSDC de la PDA `[b"game", wallet]`; solo el
programa la mueve. La wallet nunca aprueba a ninguna clave.

| Dato | Valor | Fuente |
|---|---|---|
| Ventanas de Phantom | **1** para entrar (3 transacciones de base) si las tres simulan bien de antemano; **0** por sobre, duelo o venta | Entrada probada por el usuario con Phantom real (15–16 dic) |
| Approve / Revoke / SetAuthority que firma la wallet | **0** en todo el flujo | `node app/scripts/check-wallet-txs.mjs --simulate` (17 dic): 70 combinaciones estáticas + 6 simuladas en devnet |
| Transacciones del ER que firma la wallet | **0** (las firma la session key) | idem |
| Retiro con Phantom real | 195 cUSDC de la mesa llegaron a la wallet | Prueba del usuario (16 dic) |
| Qué puede hacer una session key filtrada | jugar y retirar **solo a la wallet del dueño** | tests `no_key_has_token_authority_over_the_game_account`, `a_session_key_cashes_out_only_to_the_wallet`, `nobody_else_can_cash_out_a_players_table` |
| Reservas del vault | cubren 2 × apuesta por duelo, reembolsos sin cobrar y sobres pendientes | `Arena.committed`; en 0 tras el último smoke |
| Liquidez | vault ~10 200 cUSDC (cubre 50 duelos de 100 cUSDC a la vez), faucet cargado con 30 000 (100 wallets × 3) | 17 dic |

Historia (por si preguntan): la primera versión daba a la session key un SPL `Approve` de ≤ 100
cUSDC. Phantom bloqueó la entrada ("Estás autorizando a este sitio web a retirar fondos de tu cuenta
en el futuro"), así que se cambió a la cuenta de juego en PDA.

## Calidad

- **51 tests de integración** (MagicSVM: base + ER en proceso con los programas reales de oracle, VRF, Hydra,
  session keys y eSPL) + **12 unitarios**. Todos pasan (`yarn test`, `cargo test --lib`, 17 dic).
- Cubren: precios anómalos del oracle, callbacks VRF falsos o tardíos, crank no autenticado, session keys vencidas o
  de otra wallet, feeds equivocados o viejos (> 10 s), duelos anulados con reembolso, empates, movimientos < 1 bps,
  venta de cartas y cuenta de juego cUSDC.
- Tutorial e idioma probados en producción con Chromium (17 dic), a 1280 y 375 px: abre en inglés aunque el
  navegador esté en español, los 5 pasos funcionan con y sin wallet, sin errores de consola.
- JavaScript de producción: 190,8 KB app + 141,6 KB React + 391,9 KB Solana/Anchor (gzip 60,4 / 45,4 / 112,8 KB).

## Integraciones de MagicBlock usadas

Ephemeral Rollup (Player y Arena delegados), Pricing Oracle en el ER (5 feeds Pyth Lazer), VRF
(sobres y mazo del bot), Hydra crank (liquidación automática), Session Keys V2 y Ephemeral SPL Token
(cuenta de juego en la mesa y vault). Seis en un solo programa Anchor.

## Phantom en el celular (por si preguntan)

- Funciona en la app de Phantom con **Testnet Mode → Solana Devnet** activado: renovar sesión, duelo y ranking
  probados por el usuario el 16 dic. Solo aparece el aviso amarillo de "dominio nuevo", que es informativo.
- Causa del bloqueo que vimos ("Solicitud bloqueada: Esta dApp podría ser maliciosa"): el Phantom del celular
  estaba en **mainnet**. Una wallet en mainnet no puede simular transacciones de devnet (las cuentas y el
  blockhash no existen ahí), y Phantom bloquea lo que no puede simular. Por eso `signMessage` pasaba y hasta
  un Memo de 1 firmante se bloqueaba. El código y el dominio estaban bien.
- Igual quedaron las buenas prácticas de Phantom: un firmante por transacción (solo la de sesión lleva la
  session key, después de la wallet), simulación antes de pedir la firma y límite/precio de cómputo
  explícitos; la guardia lo verifica.

## Límites conocidos (por si preguntan)

- El crank usa ~75 transacciones por duelo (solo una liquida); ajustable con `CRANK_ITERATIONS`.
- 8 slots de duelo en la Arena: máximo 8 duelos simultáneos.
- El Player no se commitea de vuelta a base todavía (`commit_player` pendiente).
- Solo duelos contra el bot; PvP es la siguiente fase.
- Si un activo sale de verdad de su banda de precio, se anulan todos los duelos hasta ampliar la banda con un upgrade.
- Phantom no le dice a la app en qué red está: la app detecta el problema por el saldo de devnet.
