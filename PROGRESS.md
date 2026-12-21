# Candle Clash — Progreso

Estado al 21 dic 2026. **`main`** = versión que se entrega: **cUSDC, programa `3G3C…`** (plan B,
cuenta de juego sin approve), app en vivo en **https://candle-clash-two.vercel.app**. La rama
`feature/cusdc` se fusionó en `main` el 16 dic, después de que el usuario probara con Phantom real la
entrada, sobres, duelo y el retiro (195 cUSDC llegaron a la wallet). La **versión anterior con fichas**
es el programa `5jyX…`: sigue desplegado en devnet pero la app ya no lo usa. `feature/polish` (ranking, UI móvil,
un firmante por transacción con simulación previa, ayuda para usar Phantom móvil en devnet) se fusionó en `main` el 16 dic,
después de que el usuario la probara en la PC con la extensión. `feature/clash-arcade` se fusionó en `main` el
18 dic (PR #2, `de9ada8`), `feature/clash-3d` el 20 dic (PR #3, `547730a`) y `fix/no-2d-flash` el 21 dic
(PR #4, `33b08b1`). Especificación: [SPEC.md](SPEC.md).

## Despliegue actual (devnet)

### Programa principal (cUSDC)

| Qué | Valor |
|---|---|
| Program id | `3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6` (keypair `~/keys/candle-clash-cusdc/program.json`; `scripts/deploy-devnet.sh` la usa) |
| ProgramData | `FRKogoWZi7jXqEC6m3frCCoKALFMETNCpNm7VdFzMRpf`, 511 544 bytes desde el upgrade del 17 dic (slot 534 089 250) |
| IDL on-chain | `AVCwQY16RE2hn1s6mtZYRTKyp7ZkzkqHiNE6fgrAo87f` |
| Arena PDA | `CevjSWqib4ksPMA2kjWcVnsN8dYtKZPU96uDVCoqwk9C`, delegada |
| Mint cUSDC | `7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr` (6 decimales, keypair `~/keys/cusdc-mint.json`, metadata `4PXbhu8R…`) |
| Vault / faucet | vault PDA `6ijRR4p3…` (10 000 cUSDC en el ER), faucet PDA `TfAWnJHa…` (30 000 cUSDC) |
| App en vivo (Vercel) | https://candle-clash-two.vercel.app (producción = `main`, Root Directory `app`) |
| Upgrade authority / pagador | `47HQ5KWdobXAbdku62Gg1cutQdPM8EWjhqNrXtWAsfrY` (`~/keys/devnet-dev.json`) |

Detalle en la sección "Mejora 1" más abajo.

### Versión anterior con fichas (`5jyX…`, ya no la usa la app)

| Qué | Valor |
|---|---|
| Program id | `5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC` (keypair en `target/deploy/candle_clash-keypair.json`, gitignored: **respaldarla**) |
| ProgramData | `9McLGJBd3VVokDR8bcVTosJirTxeHH6t7wKEmkyZ5Tqf`, 388 192 bytes desde el upgrade del Día 7b (slot 533 488 030), SBPF v3. Deploy en el slot 533387769; upgrade con session keys en el slot 533391925 (la CLI 4.5.0 extendió la cuenta sola, costó ~0,07 SOL); upgrade del Día 5 (log de precios finales) en el slot 533407105, 381 688 bytes |
| Arena PDA (`[b"arena"]`) | `Fiz2s7vFdr7dqLxR8NU8gEmxwg9HKx6uCovUGgK3LjUN`, delegada en el slot 533387784, `bot_reserve` 1 000 000, fondeada para la renta de 1000 cranks |

### Infraestructura común

| Qué | Valor |
|---|---|
| ER | `https://devnet-as.magicblock.app/` (validador 2.1.2) |
| Validador ER | `MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57` |
| Base RPC | `https://rpc.magicblock.app/devnet` (Agave 4.5.0) |
| Router | `https://devnet-router.magicblock.app/` (`getDelegationStatus`) |

Feeds del Pricing Oracle (solo en el ER), en orden de asset id, con el exponente
tomado de `pyth_lazer_list.json` (el campo de la cuenta no es fiable: cambió el 17 dic):

| id | Activo | Lazer id | Cuenta | Exp. |
|---|---|---|---|---|
| 0 | SOL/USD | 6 | `ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu` | −8 |
| 1 | BTC/USD | 1 | `71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr` | −8 |
| 2 | ETH/USD | 2 | `5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG` | −8 |
| 3 | BONK/USD | 9 | `4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss` | −10 |
| 4 | PEPE/USD | 4 | `4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x` | −10 |

Otros: cola VRF delegada `5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc`, programa
VRF `Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz`, Hydra ephemeral
`eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf`.

## Verificado en la red real (smoke test, Día 4a)

`node app/scripts/smoke-devnet.mjs` con el jugador `13K9ZnPAL9kaHkKXHWSCPTYQkC451Fq51mPxvzQEoSSZ`
(keypair en `~/keys/candle-clash-smoke/`, le quedan ~0,03 SOL):

- `init_player` y `delegate_player` en base; el Player aparece en el ER en ~2 s.
- `open_pack`: el callback VRF real llega en ~1,4 s.
- `start_duel_vs_bot`: el callback VRF llega en ~1,6 s (67 690 CU) y crea el crank.
- El cranker público de MagicBlock (`DCuc1bsf…`) hizo el settle 0 s después del final
  del duelo (`Trigger` + `crank_settle_duel`, 43 258 CU). 77 transacciones del crank, 0 errores.

Día 4 (session keys, después del upgrade):

- `node app/scripts/smoke-devnet.mjs` (ahora con `SESSION=1` por defecto): `create_session_v2` en base,
  y `open_pack` / `start_duel_vs_bot` firmados solo por la session key en el ER. El ER clona el
  token desde base sin problema. Callback VRF del sobre en 1,9 s, settle del crank 0 s después del final.
- El código de `app/src/lib` corrido en Node con una wallet nueva (`67mmxEDd…`): una sola transacción
  `init_player` + `delegate_player` + `create_session_v2` (1 firma), Player en el ER en 1,3 s, sobre,
  duelo liquidado por el crank. La renovación de sesión devolvió los 0,005 SOL de la key vieja.

Día 5 (duelo en vivo, con el código de `app/src/lib` en Node): 59 lecturas de los 5 feeds en 60 s
(una por segundo, `getMultipleAccountsInfo`, ~320 ms, 0 fallos). Los precios finales se encontraron en el
log del settle 3,6 s después; el puntaje recalculado coincidió con el on-chain (21 / −35).

## Qué hay en el programa

Base: `init_player`, `delegate_player`, `init_arena(bot_reserve)`, `delegate_arena`.
ER: `read_prices`, `start_duel_vs_bot(picks, stake)`, `bot_deck_callback`,
`crank_settle_duel(slot)`, `settle_duel(slot)`, `cancel_pending_duel(slot)`,
`open_pack`, `open_pack_callback`, `cancel_pack`.

`start_duel_vs_bot`, `open_pack`, `cancel_pack` y `cancel_pending_duel` aceptan la wallet **o** una
session key: cuentas `signer` (firma y paga el VRF), `authority` (la wallet, sin firma) y
`session_token` opcional (`SessionTokenV2`, `#[session_auth_or]`).

Tests: `yarn test` (26 MagicSVM, 4 de session keys) + `cargo test --lib` en el programa (6 unitarios).
Build: `yarn build` (= `scripts/build-sbf.sh`). Deploy: `bash scripts/deploy-devnet.sh`.

## Decisiones tomadas

### Día 1 — oracle y Player
- Proyecto renombrado a `candle_clash` con un program id nuevo (el de binary-prediction era de MagicBlock).
- Las 5 direcciones de feed están fijas en `oracle.rs` (PDA `[b"price_feed", b"pyth-lazer", "<id>"]`
  bajo `PriCems…`). Se validan la dirección, el owner `PriCems…`, `feed_id == dirección`,
  `posted_slot > 0`, precio > 0 y `|ahora − publish_time| ≤ 10 s`.
- Las copias en base son del Delegation Program, así que el chequeo de owner hace que solo
  se pueda leer en el ER.
- `init_player` usa `init` (no `init_if_needed`) para que no se puedan volver a acuñar fichas.

### Día 2 — Arena y duelos
- SDK `ephemeral-rollups-sdk` 0.18.2 (la línea compatible con Anchor 1.0.2) con las features `vrf` y `crank`.
- `DuelSlot` guarda una copia de las cartas de ambos mazos (`cards_a`/`cards_b`), porque el
  bot no tiene Player. `Player.active_slot` permite un solo duelo activo por jugador.
- El stake se descuenta al jugador **y** a la reserva del bot al empezar; el pago es `2*stake` o, en empate, el reembolso.
- Puntaje en i128 con checked ops, trunca hacia 0. `delegate_arena` lee solo el
  discriminador y la authority (una Arena completa desbordaba el stack BPF).

### Día 3 — VRF, sobres y crank
- El duelo empieza en el callback VRF, no en la solicitud (estado `PENDING_VRF` → `RUNNING`).
  Los precios de inicio se leen en el callback.
- Cada callback queda ligado a `request_id` y al estado, así que uno tardío o repetido falla.
  `cancel_pending_duel` y `cancel_pack` reembolsan después de 30 s sin callback.
- Sobres: 100 fichas, 3 cartas, rareza 70/22/7/1 % (bytes de la randomness), tope de 16 cartas.
- El settle lo hace un crank Hydra creado en el callback, con la Arena como sponsor.
  `crank_settle_duel` se autentica con `hydra_crank_caller`; si el crank es otro o la
  ejecución llega antes del final, no hace nada.
- `settle_duel` manual queda como respaldo dentro de `SETTLE_GRACE_S = 10`. **Pasado el plazo,
  el duelo se anula y se devuelven los stakes** (antes el jugador perdía): el momento lo
  decide el crank, así que una falla del crank no debe castigar al jugador.
- El crank empieza 2 s antes del final y corre cada 20 slots, 75 veces (se midieron 100 slots/s en el ER).
- `bot_deck` mezcla los 32 bytes en secuencia (un XOR simple anulaba bloques iguales; lo encontró una prueba de mutación).

### Día 4 — session keys y frontend
- Session keys V2 de `session-keys` 3.1.1 (V1 se puede revocar por cualquiera). Token ligado a
  programa + session key + wallet; caduca on-chain. Validez 24 h, top-up de 0,005 SOL para la key.
- El token vive en base; el ER lo clona como cuenta de solo lectura. No hace falta delegarlo.
- El frontend junta init + delegate + sesión en **una** transacción. Al renovar la sesión, la key
  vieja firma una transferencia de su saldo de vuelta a la wallet en esa misma transacción.
- La session key se guarda en `localStorage` por wallet (es una hot key temporal, solo vale para este programa).
- Frontend sin wallet-adapter: Phantom directo (`window.phantom.solana`). La wallet firma antes que
  las keypairs locales. Sin Anchor `Program`: `BorshCoder` + IDL, como el smoke test.
- `app/src/idl/candle_clash.json` es copia de `target/idl/`: copiarla de nuevo tras cada build.

### Día 5 — duelo en vivo
- `DuelSlot` no guarda los precios finales. En vez de cambiar el layout de la Arena (ya delegada), `resolve`
  emite `duel end prices request=<id> p0 … p4`. El cliente lo busca en las transacciones del crank
  posteriores al final (y luego en las de la Arena, para el settle manual), y verifica que el puntaje
  recalculado sea igual al on-chain.
- El marcador en vivo es una estimación del cliente: misma fórmula entera que `duel.rs`, con el
  último precio leído del ER. El definitivo es el on-chain.
- Decode del feed: 8 + 32 + VerificationLevel (1 byte si `Full`, 2 si `Partial`) y luego el mensaje.
- Precios chicos como `0,0₅1793` (el subíndice cuenta los ceros); todo en formato `es` (coma decimal).

### Día 6a — pulido y entrega
- Cartas: el texto se escala con el ancho de la carta (`container-type: inline-size` + `cqw`). La
  rareza va en su propia línea y, por debajo de 96 px, se oculta la etiqueta "Poder" y queda solo `×1,25`.
- Resultado: una línea lo explica cuando ambos puntajes son negativos ("perdiste menos que el bot").
- README en inglés para el jurado; LICENSE MIT con la atribución y la licencia de `binary-prediction`
  (© 2024 MagicBlock Pte. Ltd.). El repo de ejemplos ahora se llama `magicblock-labs/magicblock-examples`.
- IDL on-chain: Anchor 1.0 lo sube con el Program Metadata Program (`npx @solana-program/program-metadata@0.5.1`),
  comprimido con zlib: ~5,4 KB, renta ~0,0144 SOL (recuperable con `anchor idl close`).

### Día 6b — rareza por volatilidad (solo análisis, programa sin cambios)
- `analysis/volatility.py` (solo stdlib, gráficos SVG; pip no está disponible y no se instaló nada)
  y `analysis/sample_er.py` (graba el oracle del ER a 1 Hz). El informe está en `analysis/REPORT.md`.
- Datos: CoinGecko 30 d por hora (principal), 90 d y 1 d como control, y 25 min del ER real. La API
  de velas de Pyth Benchmarks da 404.
- Propuesta: poder ∝ 1 / movimiento absoluto medio en 60 s, con el más volátil en ×1,00 (por debajo
  de 1 el truncamiento convierte los movimientos de 1 bps en 0 de daño), usando la mediana de las 4
  ventanas: SOL ×1,44, BTC ×1,42, ETH ×1,40, BONK ×1,04, PEPE ×1,00.
- Al implementarlo: las cartas acuñadas guardan su `power_bps` (decidir si se migran); conviene una
  cuenta de configuración actualizable en vez de constantes.

### Día 6c — poder por tabla (activo, rareza)
- `POWER_BPS_TABLE[asset][rarity]` en `state.rs` (la tabla principal de `analysis/REPORT.md`).
  `card_damage` usa la tabla e ignora `Card.power_bps`: las cartas ya acuñadas y las del bot quedan
  balanceadas sin migrar cuentas. `Card::new` guarda el valor de la tabla (solo informativo).
  Activo o rareza fuera de rango → `InvalidAsset` (antes habría sido panic por índice).
- Tests: 26/26 de integración (cartas iniciales con 14 400 / 14 200 / 14 000; `expected_score` con su
  propia copia de la tabla) y 8 unitarios (carta vieja con 10 000 guardado puntúa con la tabla; bot;
  piso ×1,00 y orden por rareza).
- UI: `POWER_BPS_TABLE`, `powerBps`, `fmtPower` en `app/src/lib/config.ts` (CardView, tabla final y
  marcador en vivo).
- Upgrade en devnet: slot 533 453 268, 382 560 bytes, costo 0,0042 SOL, sin buffers sobrantes.
- Verificado en devnet con el código de `app/src/lib` y una wallet con cartas acuñadas antes de la
  tabla (poder guardado 10 000). Duelo con movimiento real: SOL LONG −0,080 % → −11, BTC SHORT
  −0,030 % → +4. On-chain −7 / −17, recalculado por la UI −7 / −17 (coincide); con el poder
  guardado habría sido −5 / −17. Settle [`219dE3v3…`](https://explorer.solana.com/tx/219dE3v3npNJcstsV6vgqLYnXDnWYrjmm5TxLpDgg7sw1RvbNaAQJwf3335zYxAQcZDL1koex6nydQrRhey9Pvnv?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F).
  Las cartas del bot ya se crean con el poder de la tabla (SOL común 14 400).
- IDL subido: metadata `C6rVgJh31emAec6QekWNZhyvDv5nKzKYyFDEMnXxCPnd` (seed `idl`), costo 0,01466 SOL.
  Se subió el IDL del build nuevo: solo difiere del desplegado en un comentario de `power_bps`.

### Día 6d — movimiento en centésimas de bps
- Problema: `move_bps` entero truncaba a 0 los movimientos < 1 bps de un minuto tranquilo.
- `duel.rs`: `move_cbps = (fin − inicio) × 1 000 000 / inicio` (`MOVE_SCALE`), daño y puntajes
  (`score_a/score_b`) en **centésimas de punto**. Aritmética i128 checked; probado en los extremos de i64.
- Tests: 27/27 de integración (nuevo `sub_bps_moves_still_score`: todos los activos +0,6 bps puntúan
  on-chain) y 9 unitarios (nuevo `sub_bps_moves_score` con el caso real BTC 45 371,35 → 45 367,29:
  −89 cbps, SHORT ×1,42 → +1,26 pts).
- UI: `moveCbps`, `fmtMove` (% con 4 decimales: `-0,0089%`), `fmtPts` (puntos con 2 decimales:
  `+1,26`); escala de la barra de daño ×100; columnas más anchas.
- Análisis: grabé 20 min de mercado tranquilo (`analysis/data/er_samples_quiet.csv`). Cartas con 0
  de daño: 8–15 % → 0–3 % (el 0 que queda es precio sin cambio, por el tick grueso de BONK/PEPE).
  Empates: ~4–5 % → 1,3 % (estructural: mismos activos y direcciones). La tabla de poder **no** se
  reescala (multiplicador adimensional); el ancla ×1,00 ya no es necesaria pero se mantiene. En el
  mercado tranquilo PEPE decide más (34 %); una sola muestra, no cambié la tabla. Ver
  `analysis/REPORT.md` § Día 6d.
- Duelos resueltos antes del upgrade tienen puntajes en puntos enteros; la UI los mostraría ÷100.
- El IDL on-chain no cambia de forma (solo un comentario de `score_a`): no hace falta resubirlo.
- Upgrade en devnet: slot 533 471 728, mismo tamaño (382 560 bytes), costo 0,00197 SOL, sin buffers.
- Verificado con un duelo real (código de `app/src/lib`): on-chain −385 / 347 (−3,85 / +3,47 pts),
  recalculado por la UI igual; ganó el bot. SOL LONG +0,0045 % (0,45 bps) sumó +0,64 pts, que antes
  habría sido 0. Settle [`45v8SkU3…`](https://explorer.solana.com/tx/45v8SkU3ZdKyLHeVanvjqneykw1DXeEpPLQaLpFHmL2s1jhpYrkfU8uA5TsKKMR8Liy9pKL591faLXgGF1ipSK5V?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F).

### Día 7 — entrega
- Vercel: `app/vercel.json` (framework vite, `yarn install --frozen-lockfile`, `yarn build`, `dist`, cache
  inmutable para `/assets`, headers básicos). En Vercel: Root Directory = `app`, sin variables de entorno.
  Chunks separados `solana` / `react` / app (el chunk de Solana carga sin `Buffer` global: probado).
  Bundle revisado: sin claves; `VITE_*` se inlinea, así que nunca poner secretos ahí.
- Onboarding: `FundsCheck` aparece si el saldo de devnet < `MIN_SOL` (0,015; el onboarding mide 0,009562).
  Phantom no expone su red: el saldo de devnet es la señal. Botón "Pedir 1 SOL de devnet" con
  `requestAirdrop` sobre `rpc.magicblock.app/devnet` (llega en 1,5–2,7 s; el faucet RPC de
  `api.devnet.solana.com` responde 410). Fallback: faucet.solana.com con botón para copiar la dirección.
  El saldo se sondea cada 4 s mientras falte. Los errores de "sin fondos" agregan la pista.
  Guía de 3 pasos en la portada. Probado con el build de producción en jsdom (Phantom simulada):
  sin Phantom, portada, wallet sin SOL → airdrop real → botón de firmar habilitado.
- `fmtPrice`: BONK/PEPE muestran todos los dígitos del entero crudo (`0,0₅18113`), antes 4 cifras.
- README: "Try it" (URL de Vercel como placeholder `YOUR-APP`), sección de balance por volatilidad con
  `analysis/charts/readme_decisive.svg` (`python3 analysis/readme_chart.py`), conteo de tests 27 + 9.
- `PITCH_FACTS.md`: latencias, CU, costos y simulaciones medidos el 15 dic, con firmas de ejemplo.
- Desplegado en Vercel: https://candle-clash-two.vercel.app (link puesto en el README). Falta probar en un navegador real con Phantom.

### Día 7b — inglés, venta de cartas, fallas de la Arena
- UI en inglés por defecto con selector EN/ES en la barra superior (`app/src/lib/i18n.tsx`: diccionario
  plano, `t()` / `tr()` con `**negrita**` y nodos React como variables, idioma en `localStorage`
  `candle-clash:lang`, `<html lang>`). Números y fechas con `numLocale()`: punto decimal en EN, coma en ES
  (también `fmtPrice`: `0.0₅18113` / `0,0₅18113`). `RARITIES` y `WINNER` de `config.ts` pasaron a
  `rarityName()` / `winnerText()`.
- `sell_card(card_idx)` (ER, wallet o session key): quema la carta y paga `SELL_PRICE_BY_RARITY`
  = 10 / 30 / 80 / 250 fichas (reventa esperada de un sobre 65,1 < 100, test incluido). Las cartas
  siguientes se corren un lugar (se conserva el orden). Rechazada con duelo activo (`active_slot`, incluye
  `PENDING_VRF`; se bloquea toda venta, no solo las cartas del mazo, porque los picks son índices) y si
  quedarían menos de 3 cartas. Las fichas se acuñan (no salen de la reserva del bot): así no hace falta
  la Arena como cuenta. Errores nuevos 6027 `SellDuringDuel`, 6028 `InvalidCard`, 6029 `TooFewCards`.
  Con un sobre pendiente se puede vender (el callback escribe en `card_count`).
- UI: botón "Sell cards" en la Colección (modo venta, insignia `+precio`, confirmación). Con la colección
  llena el botón se resalta.
- Tests: 31/31 de integración (4 nuevos de venta) + 9 unitarios. `.so` 388 192 bytes (+5 632).
- Upgrade en devnet: slot 533 488 030, 388 192 bytes, costo 0,016462 SOL (la CLI extendió ProgramData
  sola), sin buffers sobrantes. IDL on-chain actualizado (metadata `C6rVgJh3…`, contiene `sell_card`),
  costo 0,001302 SOL (la herramienta usa 100 000 µlamports de priority fee por defecto).
- Verificado en devnet con el código de `app/src/lib` y la wallet `67mmxE…` (sesión nueva `3M4ZmDVs…`):
  venta de PEPE común en el índice 3 → +10 fichas, 6 → 5 cartas, orden conservado, 12 049 CU, fee 0
  ([`3stMtcb8…`](https://explorer.solana.com/tx/3stMtcb8XZiePLEDTmLLbYi3W5Pr6adEmyHvSVqy2iGXXsKWtwLdc4dqsgC1uNgy7NJxdiT2u6FS3qhqfG4CBdTm?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F)).
  Con un duelo activo (`35BH76Ng…`) la venta se rechaza con `0x178b` = 6027 `SellDuringDuel`; después del
  settle del crank se vende de nuevo (`2kwqHX7v…`). Quedó con 4 cartas y 995 fichas.
- El ER rechaza en preflight sin logs (`custom program error: 0x178b`): `chain.ts` ahora traduce el código
  al mensaje del IDL.
- Las 5 transacciones fallidas de la Arena son reenvíos duplicados del oráculo VRF (`vrfkfM4u…`) de un
  callback que ya había entrado (mismos datos y cuentas); el programa VRF los rechaza con `0x1` antes de
  invocar a Candle Clash. No afectan a jugadores.

### Mejora 1 — cUSDC en vez de fichas (rama `feature/cusdc`, fusionada en `main` el 16 dic)
Valores acordados: 1 ficha = 0,1 cUSDC (sobre 10, venta 1/3/8/25, stake 0,1–100), faucet 100 cUSDC,
3 reclamos por wallet con 10 min entre cada uno, allowance de la session key ≤ 100 cUSDC.

- **Spike (`ed3e863`, `spikes/cusdc/RESULTS.md`).** Mint `7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr`
  (6 decimales, mint authority `47HQ…`, sin freeze; keypair `~/keys/cusdc-mint.json`). Depósito shuttle
  visible en el ER en 1,7 s (0,006861 SOL), retiro 2,4 s (0,003005 SOL), approve en el ER 123 CU, CPI de
  gasto por delegado 7 760 CU, pago firmado por PDA 7 723 CU. El vault PDA se fondea desde el cliente
  (init + delegate de su eATA + shuttle hacia su ATA), sin CPI a eSPL. Una session key filtrada puede
  mover su allowance con un transfer SPL directo a cualquier ATA delegado: por eso el tope y el revoke.
- **Etapa 1, programa (`d542186`).** Program id nuevo `3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6`
  (keypair `~/keys/candle-clash-cusdc/program.json`; `target/deploy/candle_clash-keypair.json` sigue
  siendo la de `5jyX…`, no tocar). `Player.chips` → `owed`, `Arena.bot_reserve` → `committed`
  (2 × stake por duelo en curso), `FaucetClaim`. Instrucciones nuevas `claim_faucet` (base),
  `expire_duel` y `claim_owed` (ER). Errores 6030–6037. Stake/sobre se cobran con `transfer` SPL
  firmado por el signer (dueño o delegado con allowance, verificado antes); pagos firmados por el PDA
  `table_vault`. 39/39 MagicSVM + 9/9 unitarios. `.so` 477 688 bytes.
- **Etapa 2, frontend (`f7e5b08`).** `app/src/lib/espl.ts`: builders de eSPL portados del SDK 0.18.2
  (el SDK trae otra copia de web3.js y dependencias pesadas); `spikes/cusdc/check-espl.mjs` comprueba
  que son idénticos byte a byte (depósito, retiro, ATA, depósito a un PDA). Entrar = una ventana de
  Phantom con `signAllTransactions` y 3 transacciones (jugador + sesión; faucet + depósito; approve en
  el ER, enviado cuando `getDelegationStatus` del ER da `isDelegated: true` para el ATA). La sesión se
  guarda apenas aterriza la primera. Panel "Your cUSDC" (wallet / mesa / allowance, faucet con cuenta
  regresiva, depositar, re-autorizar, retirar = revoke + withdraw, cobrar lo adeudado). Stakes
  decimales con tope por saldo, allowance y lo que cubre el vault. Probado en jsdom; tx de faucet +
  depósito 1 094 bytes, retiro 871 (límite 1 232).
- **Etapa 3, scripts y docs.** `app/scripts/setup-arena.mjs`: Arena + faucet (mint hasta 30 000 cUSDC)
  + vault (mint + depósito eSPL de 10 000 cUSDC), idempotente; importa `espl.ts` directo (Node ≥ 23.6).
  `scripts/deploy-devnet.sh` usa la keypair nueva y pide 2,6 SOL (renta 1,23 + buffer 1,23 que se
  devuelve). `smoke-devnet.mjs` cubre faucet, depósito, approve, sobre, duelo, venta y retiro.
  `app/scripts/cusdc-metadata.mjs` crea la metadata Metaplex ("cUSDC"): simulado, **cuesta 0,0119 SOL**
  (no 0,006), sin enviar.
- **Despliegue en devnet (15 dic).** Programa `3G3C…` en el slot 533 525 551, ProgramData
  `FRKogoWZi7jXqEC6m3frCCoKALFMETNCpNm7VdFzMRpf`, 477 688 bytes, renta 1,230492 SOL, sin buffers sobrantes.
  Arena `CevjSWqib4ksPMA2kjWcVnsN8dYtKZPU96uDVCoqwk9C` delegada. Faucet PDA `TfAWnJHa…` con 30 000 cUSDC
  (ATA `8wS4U4cX…`). Vault PDA `6ijRR4p3…` con 10 000 cUSDC en el ER (ATA `85qJvDdz…`, visible 1,9 s
  después del depósito). IDL on-chain `AVCwQY16…` (0,0193 SOL: renta de 60 KB sin comprimir).
  Metadata `4PXbhu8R…` "Candle Clash test USDC" / "cUSDC", mutable, sin URI (0,011898 SOL).
  Gasto total de `47HQ…`: 3,8726 → 2,5306 SOL (1,342 SOL, incluye 0,04 al jugador del smoke test).
- Preview de Vercel de la rama: https://candle-clash-git-feature-cusdc-jean-luka.vercel.app (build OK
  del commit `3e7c73f`). Está detrás de la protección de despliegues de Vercel (redirige a login de
  Vercel): para que la abra cualquiera hay que desactivar "Vercel Authentication" en Settings →
  Deployment Protection del proyecto.
- El primer intento del setup se cortó: la transacción de mint del vault no tenía priority fee y expiró
  (lección 3). `setup-arena.mjs` ahora agrega 20 000 µlamports, reenvía cada 2 s y reintenta.
- **Smoke test completo** (jugador `CaTNpMDY…`, keypair en `~/keys/candle-clash-smoke/`):
  faucet + depósito de 100 cUSDC ([`4NL9bDRZ…`](https://explorer.solana.com/tx/4NL9bDRZ3Cdx7pvVst9bbfj3wBJp2hLc3PGX7VNPTLFKz384jpu8K7x4gTWywuWM2Wu6RwixRbnVSKk6CLxSsw2y?cluster=devnet), 159 871 CU, 0,008011 SOL,
  saldo en el ER 4,1 s después), approve de la sesión en el ER (`23azkZ4b…`, 123 CU), sobre
  (`2zeCE1g3…`, 40 995 CU, callback VRF 1,8 s), duelo de 5 cUSDC (`BYEgTeRn…`, 79 423 CU, callback 1,6 s),
  settle del crank Hydra 0 s después del final ([`28ZUcRsZ…`](https://explorer.solana.com/tx/28ZUcRsZVYmjcDNGaWah5hDp5s4GS6Ujd9G9uFnHiL5QbXLi9YK1qzefwnU1GNg7JSCuMyTbSv3H29giBF5qaUEf?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app%2F), 62 989 CU, ganó el bot),
  venta de SOL común +1 cUSDC (`323UmZwG…`, 33 667 CU), revoke (`5pC42EY1…`, 102 CU) y retiro de 86 cUSDC
  ([`NqXTb8q3…`](https://explorer.solana.com/tx/NqXTb8q3cg3Gzh481kfCP6u4b9LqB9t7A9D3Gm6k7UAgokwEcgGXgM7eFQxS2XX25Di8EufE7KjZ22XVKyrC8bD?cluster=devnet), 103 602 CU, 0,003017 SOL, en la wallet 4,2 s después).
  Vault 10 000 → 10 014 (+10 sobre, +5 stake perdido, −1 venta). Fee 0 en todas las del ER.

### Mejora 1, plan B — cuenta de juego sin approve
**Por qué.** Con Phantom real, la entrada se bloqueó: "Solicitud bloqueada. Estás autorizando a este
sitio web a retirar fondos de tu cuenta en el futuro". Era el paso 3 del lote de entrada: un SPL
`Approve` de la cuenta cUSDC de la wallet a la session key, en el ER. Phantom rechaza el lote entero
(ninguna transacción de esa wallet llegó a `3G3C`).

**Diseño.** Cada jugador tiene una *cuenta de juego*: el ATA de cUSDC de la PDA `[b"game", wallet]`,
delegado al ER con eSPL. El programa cobra sobres y stakes firmando con las seeds de esa PDA y paga
desde el vault a esa cuenta. La session key solo actúa a través del programa. La wallet firma solo
transacciones de **base** que sacan tokens de su propia cuenta: crear jugador + sesión, y faucet +
crear la cuenta de juego + depósito eSPL. Ningún Approve/Revoke/SetAuthority y nada en el ER.

- **Etapa 1 (commit `cf5e39d` + arreglo).** Programa (`game` + `game_ata` en `open_pack` y
  `start_duel_vs_bot`, pagos al `game_ata`), tests MagicSVM 39/39 (sin allowance; ninguna clave puede
  mover la cuenta de juego con un transfer SPL directo; no se puede usar la cuenta de otro jugador),
  unitarios 9/9. Frontend: entrada en 2 transacciones de base; se quitaron allowance, re-autorizar y
  el retiro (vuelve en la etapa 2).
- **Guardia** `node app/scripts/check-wallet-txs.mjs [--simulate]`: arma con el código de la app las
  27 combinaciones de transacciones que firma la wallet (3 estados del jugador × 5 situaciones de
  saldo, faucet y depósito) y falla si alguna va al ER, tiene una instrucción SPL Token, llama a un
  programa fuera de la lista, deposita fuera de la cuenta de juego o no crea antes esa cuenta. Revisa
  también el código (todo `send("er")` lo firma la session key). Autoprueba: marca la transacción de
  approve vieja. `--simulate` simula la entrada en devnet con una wallet de airdrop: sin
  instrucciones internas Approve/Revoke/SetAuthority/CloseAccount, la cuenta de la wallet sin delegado.
- **Upgrade de `3G3C`** en el slot 533 531 804 (479 208 bytes, 0,006372 SOL) e IDL on-chain
  actualizado (0,000424 SOL).
- **Lección:** el shuttle de eSPL acredita el ATA canónico del destino, y ese ATA **tiene que existir
  en base**. El primer smoke (jugador `4ZWDCtKR…`) depositó 100 cUSDC sin crearlo: el eATA quedó
  delegado con saldo 0 y el ER nunca proyectó la cuenta. Ahora el paso de depósito crea el ATA de la
  cuenta de juego (idempotente) y la guardia lo exige.
- **Prueba del usuario (15 dic):** entrada con Phantom real sin bloqueo (al 2º intento), 2 sobres y
  un duelo de 5 cUSDC ganado. Reportó tres problemas, resueltos en la etapa 2a (`beac832`):
  - El 1er intento falló con "Simulation failed … Logs: []" porque tardó en firmar: el blockhash
    venció. El RPC de devnet no dice "blockhash not found", así que `submit` consulta la red
    (`getBlockHeight` / `isBlockhashValid`) y `sendBatch` reconstruye el paso pendiente y pide firmar
    de nuevo (hasta 3 rondas) con aviso en la UI; los pasos que ya entraron no se reenvían. Otros
    errores de preflight muestran los logs reales (`getLogs()`). Probado en devnet con una wallet que
    firma tarde a propósito: venció, avisó y entró en la 2ª ronda.
  - "Duelo vs bot (5000000 cUSDC)": el stake iba sin formato en `game.ts`. Revisados todos los
    montos de la UI con un script que lista cada `t()` con montos: era el único.
  - La tabla final quedaba en "Buscando los precios finales…": el efecto dependía del objeto `duel`,
    que App recrea cada 1,5 s al leer el ER, y se cancelaba antes de terminar sus ~13 lecturas
    seguidas al ER de Asia. Ahora depende del id del duelo, lee en paralelo y una transacción
    ilegible (web3.js rechaza las de versión 1) no aborta la búsqueda. **`main` tiene el mismo
    efecto con `duel` en las dependencias** (`LiveDuel.tsx`); no se tocó.
- **Etapa 2b/2c, retiro (`31909a8`, `46ef909`).** `cash_out(amount)` en el ER (wallet o session key)
  mueve de la cuenta de juego a la copia en el ER de la cuenta de la propia wallet (destino fijo).
  En la app es una sola ventana de Phantom, todo en base: la 1ª vez, abrir la cuenta de la wallet en
  el ER (init + delegate de su eATA, 0,0039 SOL); luego, el retiro eSPL (0,0030 SOL). Entre ambas, la
  session key firma `cash_out`. Tests 41/41 (+2). Upgrade de `3G3C` en el slot 533 541 913
  (490 632 bytes, 0,0319 SOL) e IDL (0,0014 SOL). La guardia cubre el retiro y lo simula.
  - **Caso borde encontrado en devnet:** si `cash_out` entra y el retiro de base falla (al jugador
    del smoke le faltó SOL), los cUSDC quedan en la copia de la wallet en el ER. La app los lee como
    "en camino" (`Funds.inTransit`), avisa y el siguiente retiro los trae (`cash_out` solo mueve lo
    que falta). Probado: 89 cUSDC recuperados con un retiro, en 5,6 s.
  - Prueba completa con el código de la app (sesión nueva → depósito de 20 → retiro): `cash_out`
    `vCJFpAYP…` (15 061 CU, fee 0) por la session key y retiro `5vWHyaxg…`; de vuelta en 7,5 s.
- **Costo total del plan B:** la wallet `47HQ…` pasó de 2,5306 a 2,4138 SOL (0,117 SOL: dos
  upgrades 0,0383, IDL 0,0019, fondeo del jugador del smoke 0,04 + 0,0367).

### Merge a `main` (16 dic)
- **Prueba del usuario:** retiro con Phantom real en el preview: los 195 cUSDC de la mesa llegaron a la
  wallet. Versión cUSDC validada (entrada, sobres, duelo, retiro).
- Encabezado: el badge decía "0 cUSDC" con todo el saldo en la wallet. Ahora muestra
  "Mesa X · Wallet Y cUSDC" (EN: "Table · Wallet"), con tooltip que explica cada uno.
- `feature/cusdc` fusionada en `main` (fast-forward); README, PITCH_FACTS y este archivo toman `3G3C…`
  como el programa principal y `5jyX…` como la versión anterior con fichas. Vercel despliega
  producción desde `main`.

### Rama `feature/polish` (16 dic) — ranking y celular (fusionada en `main` el 16 dic)
- **Ranking (etapa 1, `3338e86`), solo frontend.** `app/src/lib/leaderboard.ts`: la lista de jugadores es la unión
  de `getProgramAccounts(3G3C…)` en el ER (Players vivos), `getProgramAccounts(Delegation Program)` en base con el
  discriminador de Player y tamaño 144, quedándose solo con las direcciones que son la PDA `[player, authority]`
  de `3G3C` (el programa de fichas `5jyX…` tiene el mismo discriminador), y `getProgramAccounts(3G3C…)` en base
  (creados sin delegar). Luego los datos vivos de todos con `getMultipleAccountsInfo` en el ER. Medido: las tres
  fuentes coinciden, 4 jugadores en ~1,3 s. Columnas V / D / E (empates = `duels_played − wins − losses`;
  los anulados no cuentan on-chain) y % = victorias / duelos. Mi fila sale del Player vivo y va destacada.
  Se actualiza cada 30 s. Chequeo: `node app/scripts/check-leaderboard.mjs` (decodificación y orden offline +
  lectura real de devnet).
- **cUSDC ganados: no se pueden sacar solo del frontend.** El Player no guarda montos; el ER no devuelve
  `pre/postTokenBalances` en las transacciones; y la cuenta de juego y el Player aparecen en cada ejecución
  del crank (~77 por duelo: 238 firmas para 3 duelos). Para mostrarlo habría que cambiar el programa
  (contador en el Player o en una cuenta nueva); no se hizo.
- **Celular (etapa 2, `b8a5576`).** Recorrido real en devnet con Chromium headless (Playwright, en el
  scratchpad; el sistema no tiene libnss3, se usaron los .deb extraídos) y una Phantom simulada que firma con
  una keypair desechable (`8GanNX…`, airdrop de 1 SOL): entrar, depositar, sobre, armar duelo, duelo en vivo,
  resultado, ranking, retiro. Auditoría en 375 / 390 / 414 / 430 px (y 375 en español): ancho del documento y
  elementos fuera de pantalla o botones cortados. Encontrado y arreglado: scroll horizontal en armar duelo
  (513 px: `1fr` = `minmax(auto, 1fr)`, las cartas imponían su ancho), duelo en vivo (391 px: % de movimiento
  con `min-width`) y resultado (538 px: tablas de 6 columnas). Ahora todas las pantallas miden lo mismo que la
  ventana. En el celular: marcador con el reloj arriba, apuesta en dos filas, tablas sin inicio/fin (el precio
  final está en cada fila), solo una fila de huecos vacíos en la colección, actividad apilada, y al empezar un
  duelo la vista baja al duelo en vivo.
- **Deep link.** Sin Phantom en un celular: "Open in Phantom" → `https://phantom.app/ul/browse/<url>?ref=<origen>`
  (abre el sitio en el navegador de la app o lleva a instalarla). En escritorio el mismo link va como alternativa.
  La app busca `window.phantom` durante 3 s por si la app de Phantom lo inyecta tarde.
- No se probó dentro de la app de Phantom real (no hay celular aquí): lo prueba el usuario.
- **"Solicitud bloqueada: Esta dApp podría ser maliciosa" en Phantom móvil (etapa 4; la hipótesis de los
  firmantes no era la causa, era la wallet en mainnet: ver más abajo; los cambios se mantienen como buena práctica).** Al renovar la sesión,
  en el preview y en producción. Según Phantom, el aviso sale cuando no puede predecir el resultado de la
  transacción. Diagnóstico: con `sigVerify: false` en nuestro RPC **todas** las transacciones de la wallet
  simulaban bien (la renovación: 10 203 CU), así que no fallaban; lo distinto era su forma. La renovación
  llevaba **3 firmantes** en una transacción: la wallet, la session key nueva (`create_session_v2`) y la session
  key vieja, que firmaba el `SystemProgram.transfer` de sus 0,005 SOL de vuelta (el "sweep"). La entrada
  llevaba 2 (wallet + key nueva, junto con `init_player` y `delegate_player`). Ninguna fijaba límite de cómputo.
  La guardia no lo veía: siempre armaba la entrada sin sesión anterior y simulaba una v0 con un firmante.
  Cambios, en todas las transacciones que firma la wallet:
  - Un firmante: la wallet. Única excepción: la transacción que contiene **solo** `create_session_v2`
    (el programa de sesiones exige que firme la key nueva): wallet primero, la key firma después el mensaje
    que devolvió Phantom. `init_player` + `delegate_player` van aparte. El sweep es su propia transacción,
    firmada y pagada solo por la key vieja (saldo − fee, queda en 0), después de que entra la sesión nueva.
  - `signTransaction` / `signAllTransactions` y envío por nuestro RPC con preflight (`preflightCommitment: confirmed`).
  - `prepare()` (chain.ts) simula sin firmar (`sigVerify: false`) antes de pedir la firma. Si el primer paso
    pendiente falla, no se pide nada y se muestra el log. Si falla uno posterior (depende de uno anterior),
    se firma primero lo que simula y el resto en otra ventana.
  - `SetComputeUnitLimit` (lo simulado × 1,2 + 5 000) y `SetComputeUnitPrice` (20 000 µlamports) al principio.
  - Guardia: reglas nuevas (firmantes, presupuesto de cómputo, sin `signAndSend`, simular antes de firmar,
    preflight), casos de renovación con sesión vieja, simulación con el `prepare()` de la app (la transacción
    legacy exacta) y autoprueba con la renovación vieja de 3 firmantes. 70 combinaciones estáticas + 6 simuladas.
  - Verificado en devnet con la Phantom simulada: entrada nueva = 1 ventana, 3 transacciones (1, 2 y 1
    firmantes, ninguna firmada antes que la wallet); renovación = 1 transacción de 2 firmantes y el sweep
    dejó la key vieja en 0; retiro = 1 firmante.
- **Diagnóstico del bloqueo móvil (etapa 5; la conclusión resultó equivocada, ver abajo).** Página oculta `/?diag=1` (commit `3383e35`, ya quitada): en
  Phantom móvil `signMessage` pasa, pero se bloquean un Memo de 1 firmante y 0 SOL y `create_session_v2`
  solo. Conclusión del usuario: es el dominio / Phantom móvil en devnet, no nuestras transacciones. Se deja
  el celular así: aviso en el celular ("Best on desktop with the Phantom extension…", EN/ES), nota en el
  README (Try it) y en PITCH_FACTS (límites). Se mantienen un firmante / simulación / compute budget.
- **Prueba del usuario en la PC (16 dic)** con la extensión de Phantom: vender, sobre, duelo, ranking, retiro,
  renovar sesión y depositar, sin bloqueo. Merge a `main` (fast-forward).
- **Causa real del bloqueo en el celular (corrige lo anterior).** El Phantom del celular estaba en **mainnet**.
  Una wallet en mainnet no puede simular transacciones de devnet y Phantom las bloquea como "dApp could be
  malicious" (por eso `signMessage` pasaba y hasta un Memo se bloqueaba). Con Testnet Mode → Solana Devnet
  funciona todo en el celular (renovar sesión, duelo, ranking), solo con el aviso amarillo de dominio nuevo.
  No era el dominio ni el código. Se quitó la "limitación conocida"; el aviso del celular pasó a ser de ayuda
  ("On mobile, open this site inside the Phantom app with … Solana Devnet enabled", EN/ES, discreto), y el
  README pide activar Devnet en escritorio y celular. Se mantienen un firmante / simulación / compute budget.
- La wallet de prueba `8GanNX…` quedó como 4º jugador del ranking en devnet (0 V · 3 D).

### Rama `feature/tutorial` (16 dic) — tutorial para jugadores nuevos (fusionada en `main` el 16 dic)

Solo frontend, el programa no cambia. `app/src/components/Tutorial.tsx`:
- 5 pasos (cUSDC mesa/wallet y faucet → sobre, rareza y poder → armar duelo LONG/SHORT → daño en el
  duelo en vivo → Ranking y Retirar). Oscurece la página, resalta el elemento con `data-tour="…"` y pone
  la tarjeta arriba o abajo de él (en celular, fija al borde contrario si el elemento es muy alto).
  Si el elemento no existe (sin wallet, sin botón de retiro), la tarjeta queda centrada.
- Se abre sola **una vez** (`localStorage` `candle-clash:tutorial-seen`, con try/catch) cuando el
  jugador ya está en el juego, sin acción en curso (`busy === null`, o sea sin ventana de Phantom) y sin
  duelo; si aparece un duelo, se cierra sola. "How to play" / "Cómo jugar" en el encabezado la reabre.
- Es modal: mientras está abierta no se puede pulsar nada (así no dispara firmas). Cambia de pestaña
  solo si no hay duelo en pantalla (LiveDuel guarda el estado en vivo) y al cerrar vuelve a la pestaña
  de antes. Next / Back / Skip, Esc y flechas.
- Textos EN/ES en `i18n.tsx` (`tour.*`). Probado con Chromium headless a 375, 430 y 1280 px con los
  componentes reales y datos falsos: la tarjeta no tapa el elemento resaltado, sin errores de consola.
- El usuario la probó en PC y celular (5 pasos bien, no interfiere con el duelo) y se fusionó en `main`.
- En el celular el selector mostró una vez "ES ES": era la traducción automática del navegador
  (página `lang="en"`, teléfono en español) cambiando el código "EN". El selector y el nombre llevan
  `translate="no"` + `notranslate`.

### Rama `feature/fx` (16 dic) — sonidos y animaciones (fusionada en `main` el 16 dic)

Solo frontend, el programa no cambia. Sin librerías nuevas (`lucide-react` ya estaba; +9 KB en el bundle).
- `app/src/lib/fx.ts`: sonidos sintetizados con Web Audio (sin archivos): sobre, carta (más brillante
  según rareza), tick en los últimos 5 s, victoria, derrota. **Apagado por defecto**; botón de altavoz en
  el encabezado, guardado en `localStorage` `candle-clash:sound` (try/catch). El `AudioContext` se crea
  en el clic. Confeti (nodos DOM + Web Animations), sacudida y `useCountUp`. Todo con try/catch.
- Sobre: se sacude **mientras** llega el VRF (la animación no retrasa la transacción), estalla al
  recibir las cartas y se voltean una por una con brillo de rareza (común suave, rara azul, épica
  violeta, legendaria dorada con destellos). Pago/cobro: los saldos cuentan hasta el valor nuevo y
  flota "+15 cUSDC".
- Duelo: el reloj pulsa en rojo los últimos 10 s, las barras de daño se deslizan, el marcador se
  suaviza. Al ganar, confeti + el marcador cuenta desde 0; al perder, sacudida leve; empate neutral.
  Solo para un duelo que se vio en curso en esa página (una recarga no repite el efecto).
- `prefers-reduced-motion`: sin confeti, sacudidas, destellos ni conteos.
- Probado con Chromium headless a 375 px (normal y movimiento reducido) con componentes reales y datos
  falsos: sin errores de consola.
- El usuario la probó en PC y celular (animaciones fluidas, sonidos OK) y se fusionó en `main`.

### Rediseño de steve-ricapa y reservas de reembolsos (17 dic) — en producción
- Commit `6762db8` (steve-ricapa): rediseño de la app, replay sin wallet y reservas en el programa
  (`Arena.committed` ahora incluye `Player.owed` y los sobres pendientes; ver `programs/candle-clash/UPGRADE.md`).
  Vercel lo bloqueó porque el autor no es miembro; se publicó con el commit vacío `c37ef64`.
- Orden "app primero": la app nueva se probó en devnet con el programa anterior (smoke OK) y luego se hizo el
  upgrade de `3G3C…` (slot 534 082 553, 504 808 bytes, 0,0391 SOL) e IDL on-chain (~0,0008 SOL).
- Sin migración manual: antes del upgrade no había deudas, sobres pendientes ni duelos activos. Cada Player se
  marca solo (bit 63 de `pack_request_id`) en su primer sobre o duelo. **No volver al binario anterior** sin reconciliar.
- Smoke tras el upgrade con un Player delegado antes (`CaTN…`): sobre, duelo, crank, venta y retiro OK; `committed` volvió a 0.
- `47HQ…`: airdrop de 1 SOL; gasto total 0,0768 SOL (incluye 0,037 al jugador del smoke); quedan 3,3369 SOL.
- El smoke falla con `FaucetCooldown` si se repite con el mismo jugador antes de 10 min.

### Rama `feature/clash-arcade` (17 dic) — fusionada en `main` el 18 dic (PR #2, `de9ada8`)

- **Aprender jugando**: tres capítulos sin Phantom. Cartas y predicciones con revancha de 15 s,
  11 ejercicios de habilidades a tu ritmo y una partida principiante con pausas opcionales.
- **Arcade → Galería de ataques**: 48 ataques individuales, 12 finales, 11 combos de dos cartas y
  un ataque triple, con sonido por movimiento. Las cinemáticas de ambos equipos se basan en
  puntajes ya observados, rotan sin repetir y respetan el giro, los poderes y el movimiento reducido.
- **Duelo 2D**: cada moneda conserva su guardián y habilidades. Cinco apariencias cosméticas,
  seis arenas, golpes articulados cada 2,4 s y ocho pistas originales. Escudo, Potenciar, Invertir
  y Definitiva en primer plano; acciones contextuales y guía con pausa. Unos 90 s por ronda
  histórica con avisos de 7 s, o 60 muestras frescas de MagicBlock en práctica sin apuesta.
- **Arcade**: reto diario UTC, supervivencia, Draft y siete jefes con precios históricos.
  Los seis rivales especiales dan avatares al vencerlos.
- **Devnet clásico**: predicciones rápidas de 5 s para XP local, sin afectar el resultado en cadena.
  [Práctica Rust](docs/tactical-devnet.md) separada: prototipo local sin desplegar ni conectar al cliente.
- **PvP amistoso asíncrono**: ambos firman mensajes con sus predicciones en Phantom e intercambian
  enlaces, sin transacciones. Las firmas determinan el minuto histórico. **Espectador**
  de solo lectura para duelos en vivo y resultados recientes de la Arena.
- Perfil local por invitado o wallet: XP, misiones, logros, estadísticas e historial de 50 partidas.
  En vivo: comparación de cartas, volatilidad, tres mazos guardados, panel MagicBlock Live, análisis
  de otra predicción, tarjeta para compartir y revancha con revisión del mazo.
- Datos: `analysis/data/er_samples.csv` → `app/scripts/arcade-prices.mjs` → `app/src/data/arcade.json`.
  Comprobación sin red: `node app/scripts/check-arcade.mjs`.

### Rama `feature/clash-3d` — fusionada en `main` el 20 dic (PR #3, `547730a`)

Combate 3D, lobby 3D y modo 2D Clásico; detalle y mediciones en el README y en PITCH_FACTS.

### Precio anómalo del oracle (17 dic) — corregido y desplegado (`fca2aef`)
- Duelo 19: BONK pasó de `191` a `19129` (100x). Pyth firmó bien (19117 × 10⁻¹⁰); fue el programa oracle de
  MagicBlock (`PriCems…`), actualizado a las 13:44:20 y 14:06:13 UTC. El ER cargó la 2ª versión a las 14:07:35, en
  pleno duelo. PEPE también saltó. El ganador no cambiaba (28,67 contra un máximo de 23,91). Afectados: duelos 17, 18 y 19.
- `oracle.rs`: `PRICE_BANDS` (por activo, ~1/10 a 10x) y `MAX_MOVE_PCT` = 5, sobre los 5 feeds. Al iniciar: el callback
  del VRF (ahora recibe también el Player) anula y acredita `Player.owed`; la app lo cobra sola. Al liquidar: anula y
  paga la apuesta. Resultado nuevo `WINNER_VOID_PRICE` = 4. Si un activo sale de verdad de su banda hay que
  ampliar la banda con un upgrade; mientras tanto se anulan todos los duelos.
- Upgrade en el slot 534 089 250 (0,0199 SOL) e IDL (0,0007 SOL). Smoke completo OK. Quedan 3,3163 SOL en `47HQ…`.
- El ER puede tardar más de un minuto en cargar un upgrade: comprobar el tamaño del programa en el ER antes del smoke.

### Revisión de documentación (17 dic)
- README: "Try it" por PC y celular, incidente del oracle, créditos. PITCH_FACTS: latencias, CU y costos medidos de
  nuevo con `3G3C…` (jugador nuevo `5ce6mfmZ…`, con airdrop; la wallet `47HQ…` no gastó nada).
- Producción probada con Chromium headless a 1280 y 375 px, navegador en español y una Phantom simulada: abre en
  inglés, y "How to play" / "Cómo jugar" recorre los 5 pasos en la portada y dentro del juego.

## Lecciones de devnet

1. **SBPF v3 obligatorio.** Devnet (Agave 4.5.0) activó `disable_sbpf_v0_v1_v2_deployment`
   (`B8JJX…`, slot 528 768 000). Anchor 1.0.2 fija platform-tools v1.52, que no tiene target
   v3, así que `scripts/build-sbf.sh` reemplaza el `.so` con
   `cargo build-sbf --arch v3 --tools-version v1.56` (Rust 1.89, con las correcciones de v3).
   El ER también tiene v3 activo.
2. **CLI Agave 4.5.0 solo para desplegar.** La CLI 3.1.10 del PATH verifica contra su
   lista de features vieja y rechaza v3. La 4.5.0 está en `~/.local/share/agave/v4.5.0/`
   (`scripts/install-agave-cli.sh`, con SHA-256 verificado). El script de deploy exige que
   la versión de la CLI coincida con la del cluster. **No usar `--skip-feature-verify`**: quita
   el chequeo que detecta un build incorrecto antes de dejar ~0,91 SOL atrapados en un buffer.
3. **Fee de prioridad + reenvío en base.** Devnet descartó `delegate_player` sin fee de
   prioridad (blockhash expirado, la firma nunca apareció). Ahora se usa `setComputeUnitPrice`
   (20 000 µlamports), reenvío cada 2 s y reintento con blockhash nuevo (seguro: una
   transacción expirada ya no puede confirmarse). En el ER no hace falta.
4. **`program_identity` en toda instrucción `#[vrf]`.** `open_pack` y `start_duel_vs_bot`
   necesitan el PDA `[b"identity"]` del programa; el IDL no lo resuelve solo.
5. En el ER el preflight no simula: la transacción se ejecuta igual. Mantener `skipPreflight: false`.
6. Las features nuevas de Agave no aparecen en `solana feature status` de una CLI vieja:
   consultar directamente la cuenta de la feature.

## Pendientes

- **Confirmar con steve-ricapa la herramienta del arte.** El README dice "GPT 6.3 Astra Max" como *to be confirmed*
  (sección Credits). Preguntarle también por los 3 fondos (`city`, `arena`, `vault`), que no tienen fuente en `art-src/`.
- Si se recarga la página a mitad de duelo, el mini-gráfico empieza en la recarga (no hay historial on-chain).
- Revocar la sesión on-chain (`revoke_session_v2`) desde la UI; hoy "olvidar sesión" solo la borra del navegador.
- Bundle de 578 KB (Anchor completo por `BorshCoder`): code-split si molesta.
- **`commit_player`** con `MagicIntentBundleBuilder`: commit cada pocos duelos o al cerrar
  sesión (el commit 11 sin fee-vault falla).
- **Cerrar cranks agotados:** cada uno retiene unos 15 600 lamports de renta en la Arena
  (fondeada para 1000 duelos). Falta una instrucción que haga `close` con la Arena como authority.
- **Ajustar el crank:** se usaron 77 transacciones por duelo cuando bastaba una. Se puede bajar
  `CRANK_ITERATIONS` o subir el intervalo, a costa de menos margen si el ER va lento.
- `init_arena` lo puede ejecutar cualquiera (ya se hizo en devnet; tenerlo en cuenta en un redeploy).
- 8 slots en total para toda la Arena: como máximo 8 duelos a la vez.
- `Anchor.toml` apunta a `tests/fixtures/dlp.so`, que no existe (solo afecta a `anchor test`, no a `yarn test`).
- PvP competitivo en cadena con precios en vivo y apuestas en cUSDC. El PvP local de Arcade es amistoso.
- Ranking con cUSDC ganados (ver "Rama `feature/polish`": requiere cambiar el programa).
