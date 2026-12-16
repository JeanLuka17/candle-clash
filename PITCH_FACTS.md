# Candle Clash — datos para el pitch

Solo datos medidos o comprobables, con su fuente. No es un guion. Fechas: 15 dic 2026, devnet.
**Programa principal: `3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6`** (cUSDC, el que usa la app en
https://candle-clash-two.vercel.app). Las secciones Velocidad, Costo, Cómputo y Uso real se midieron con
la **versión anterior con fichas**, programa `5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC` (misma lógica
de duelo, oracle, VRF y crank); los datos propios de cUSDC están en su sección.
"Medido desde la máquina de desarrollo" = una sola ubicación de red; las latencias de RPC
dependen de dónde esté quien juega.

Explorer del ER: `https://explorer.solana.com/tx/<firma>?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F`.
Explorer de base: `https://explorer.solana.com/tx/<firma>?cluster=devnet`.

## Velocidad (versión con fichas, `5jyX…`)

| Dato | Valor | Fuente / cómo verificarlo |
|---|---|---|
| Ritmo del Ephemeral Rollup | **100 slots/s (10 ms por slot)** | `getSlot` del ER cada 20 s: 100,0 slots/s (15 dic). Base devnet: 4,16 slots/s (~240 ms) |
| Callback VRF on-chain (duelo) | **3 a 19 slots del ER después de la solicitud (~30–190 ms)** | 11 duelos en la Arena: slot de `StartDuelVsBot` vs slot de `BotDeckCallback`. Ej.: `2ZRAzHej…` → `4C6cK4L5…` (18 slots) |
| Callback VRF visto por el cliente | 1,4–1,9 s (sobre y duelo) | Smoke tests del Día 4 (PROGRESS.md). Incluye confirmación y sondeo cada 500 ms del cliente |
| Liquidación automática | **0 s después del final** (blockTime del settle = callback + 60 s en los 7 duelos con log de precios finales) | Transacciones `CrankSettleDuel` de la Arena, p. ej. `9yPxSf37…`. El crank corre cada 20 slots desde 2 s antes del final: a lo sumo ~200 ms de espera |
| Lectura de los 5 precios del oracle | **mediana 320 ms, p95 322 ms, 0 fallos en 30 lecturas** (1 por segundo, una sola llamada `getMultipleAccountsInfo`) | Medido desde la máquina de desarrollo (15 dic). Día 5: 59 lecturas en 60 s, 0 fallos |
| Frescura del precio en el ER | edad mediana 0,74 s, p95 1,16 s (`publish_time` vs reloj local) | Misma medición; depende de la sincronización del reloj local |
| Jugador disponible en el ER tras delegar | 1,3–2 s | Smoke tests Día 4a y 4 (PROGRESS.md) |
| Airdrop de 1 SOL de devnet desde la app | 1,5–2,7 s | 3 pruebas con wallets nuevas contra `rpc.magicblock.app/devnet` (15 dic) |
| Firmas de wallet para jugar | **1** (crear jugador + delegar + session key de 24 h en una transacción); 0 por sobre o duelo | `5M12cfEu…` en base: `InitPlayer, DelegatePlayer, CreateSessionV2` |

## Costo (versión con fichas, `5jyX…`)

| Dato | Valor | Fuente |
|---|---|---|
| Costo de entrar (un jugador nuevo) | **0,009562 SOL** en total | Δ del pagador en `5M12cfEu…` y `3TnA48bb…` (idénticos) |
| … de eso, recarga de la session key | 0,005 SOL (queda en la key; al renovar la sesión vuelve a la wallet) | `SESSION_TOPUP_LAMPORTS`; renovación verificada el Día 4 |
| … renta + fees | ~0,0046 SOL: Player ~0,0007, registros de delegación ~0,0031, token de sesión ~0,0007, fees 22 060 lamports | Transacciones separadas del smoke test (`InitPlayer` 0,000705, `DelegatePlayer` 0,003148, `CreateSessionV2` 0,005714 con la recarga) |
| Costo por sobre o por duelo para el jugador | **0 SOL** (fee 0 en el ER; Δ del pagador 0 en todas las transacciones medidas) | 386 `CrankSettleDuel`, 5 `StartDuelVsBot`, 2 `OpenPack` de la última muestra del ER |
| Costo por duelo para el operador | ~15 600 lamports de renta del crank Hydra, retenidos en la Arena (recuperables con una instrucción `close` que falta escribir) | PROGRESS.md, Día 3 |
| Programa desplegado | 388 237 bytes de ProgramData, renta 1,00004 SOL en devnet | Cuenta `9McLGJBd…` |
| Upgrades del Día 6c, 6d y 7b | 0,0042, 0,00197 y 0,016462 SOL (7b: +5 632 bytes de programa) | PROGRESS.md |

## Cómputo (CU por transacción, ER; versión con fichas, `5jyX…`)

| Instrucción | CU | Muestra |
|---|---|---|
| `open_pack` | 33 678–33 680 | 2 |
| `sell_card` | 12 049 | 1 (devnet, 15 dic, `3stMtcb8…`) |
| `open_pack_callback` (VRF, 3 cartas) | 35 249–51 138 | 2 |
| `start_duel_vs_bot` | 57 353–69 128 | 11 |
| `bot_deck_callback` (VRF + precios de inicio + crear crank) | 67 690–86 339 | 11 |
| `crank_settle_duel` que liquida (precios finales, puntaje, pago) | 45 025–45 129 | 7 |
| `crank_settle_duel` sin nada que hacer (ejecución antes del final) | 31 508 | 386 |
| Onboarding en base (`init_player` + `delegate_player` + sesión) | 88 791–90 291 | 2 |

Todas muy por debajo del límite de 200 000 CU por instrucción. Fuente: `computeUnitsConsumed` de
las transacciones de la Arena y del programa en el ER (15 dic).

## Uso real en devnet (versión con fichas, `5jyX…`)

- **11 duelos contra el bot** jugados en devnet (request ids 1–11). Los 7 últimos (5–11) tienen el
  settle del crank con el log de precios finales; los 4 primeros son anteriores a ese log (Días 3–4).
- 853 transacciones en la Arena en el ER; 5 fallidas, **ninguna de un jugador ni de Candle Clash**: son
  reenvíos duplicados del oráculo VRF (`vrfkfM4u…`, que paga el fee) del mismo callback que ya había
  entrado en ese slot o en el anterior (mismos datos y cuentas, p. ej. `4Koz3JX3…` OK y `4GpNfNEc…`
  duplicado). El programa VRF los rechaza (`0x1`) antes de invocar a Candle Clash, así que el estado no cambia.
- Puntaje recalculado por la UI con los precios finales del log = puntaje on-chain en todos los
  duelos verificados (Días 5, 6c, 6d). Ej. 6d: −3,85 / +3,47 pts, settle `45v8SkU3…`.
- Un movimiento de SOL de +0,0045 % (0,45 bps) sumó +0,64 pts en ese duelo; con bps enteros habría sido 0.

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

## Calidad

- **41 tests de integración** (MagicSVM: base + ER en proceso con los programas reales de oracle,
  VRF, Hydra, session keys y eSPL) + **9 unitarios**. Todos pasan (`yarn test`, `cargo test --lib`, 16 dic).
- Cubren: callbacks VRF falsos o tardíos, crank no autenticado, session keys vencidas o de otra
  wallet, feeds equivocados o viejos (> 10 s), duelos anulados con reembolso, empates, movimientos < 1 bps,
  venta de cartas (precio por rareza, bloqueada en duelo y con menos de 4 cartas, reventa de un sobre < su precio),
  cuenta de juego cUSDC (nadie más la mueve, el retiro va solo a la wallet del dueño).
- Build de producción del frontend: 104,6 KB app + 141,6 KB React + 384 KB Solana/Anchor
  (gzip 31,6 / 45,4 / 110,1 KB, 16 dic; UI en inglés y español). Sin secretos en el bundle (solo URLs públicas de RPC).

## cUSDC: valor real (programa principal `3G3C…` en devnet, 15–16 dic)

Diseño actual (plan B): el saldo en la mesa está en una **cuenta de juego**, el ATA de cUSDC de la PDA
`[b"game", wallet]`; solo el programa la mueve. La wallet nunca aprueba a ninguna clave.

| Dato | Valor | Fuente |
|---|---|---|
| Entrar con 100 cUSDC en la mesa | **1 ventana de Phantom**, 2 transacciones de base (jugador + sesión; faucet + cuenta de juego + depósito) | Probado por el usuario con Phantom real en el preview: sin aviso de bloqueo |
| Approve / Revoke / SetAuthority que firma la wallet | **0** en todo el flujo (entrar, depositar, retirar) | `node app/scripts/check-wallet-txs.mjs --simulate`: 29 combinaciones estáticas + 4 simuladas en devnet, sin instrucciones internas de approve y la cuenta de la wallet sin delegado |
| Transacciones del ER que firma la wallet | **0** (todo lo del ER lo firma la session key) | idem |
| Depósito wallet → mesa | saldo en el ER **4,2 s** después de enviar | smoke `GUr2mwcy…` |
| Retiro mesa → wallet (1 ventana de Phantom) | **5,6–7,5 s** desde la firma hasta verlo en la wallet | prueba con el código de la app: `cash_out` `vCJFpAYP…` + retiro `5vWHyaxg…`; recuperación `27twHZzC…` |
| Retiro con Phantom real | **195 cUSDC** de la mesa llegaron a la wallet, sin aviso de bloqueo | Prueba del usuario en el preview (16 dic) |
| Qué puede hacer una session key filtrada | jugar y retirar **solo a la wallet del dueño**; no puede mover la cuenta de juego con un transfer SPL ni pagar a otra cuenta | tests `no_key_has_token_authority_over_the_game_account`, `a_session_key_cashes_out_only_to_the_wallet`, `nobody_else_can_cash_out_a_players_table` |
| CU en el ER (fee 0) | `open_pack` 44 394 · `start_duel_vs_bot` 73 835 · settle del crank 66 382 · `sell_card` 35 187 · `cash_out` 15 061 · callback del mazo del bot 85 640 | smoke `3Jp1kjiz…`, `kcmM4pdH…`, `v48uHzmT…`, `4BSmfUEK…`, `vCJFpAYP…` |
| Costo en SOL del jugador | entrada ~0,02 SOL (jugador 0,0007 + delegación 0,0031 + sesión 0,0057 + faucet y depósito ~0,010\*); primer retiro +0,0039 (abrir su cuenta en el ER); cada retiro 0,0030; **0 por sobre, duelo o venta** | Δ del pagador en devnet. \*Depósito medido 0,008011 sin la cuenta de juego + 0,00204 de renta de esa cuenta |
| Tests | 41 MagicSVM + 9 unitarios | `yarn test` |
| Liquidez inicial | vault 10 000 cUSDC (cubre 50 duelos simultáneos de 100 cUSDC), faucet 30 000 cUSDC (100 wallets × 3) | `setup-arena.mjs` |
| Despliegue del programa cUSDC | 490 632 bytes; renta ~1,26 SOL (recuperable si se cierra) | `solana program show 3G3C…` |

Historia (por si preguntan): la primera versión daba a la session key un SPL `Approve` de ≤ 100
cUSDC. Phantom bloqueó la entrada ("Estás autorizando a este sitio web a retirar fondos de tu cuenta
en el futuro"), así que se cambió a la cuenta de juego en PDA.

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

- El crank usa ~77 transacciones por duelo (solo una liquida); ajustable con `CRANK_ITERATIONS`.
- 8 slots de duelo en la Arena: máximo 8 duelos simultáneos.
- El Player no se commitea de vuelta a base todavía (`commit_player` pendiente).
- Solo duelos contra el bot; PvP y ranking son la siguiente fase.
- Phantom no le dice a la app en qué red está: la app detecta el problema por el saldo de devnet.
