# Práctica táctica en devnet — v1

**Estado: código Rust local, sin desplegar.** La práctica es voluntaria, individual contra un bot y sin apuesta, premios ni ranking. No está disponible en el programa desplegado por el mero hecho de actualizar el cliente. Mantener la entrada desactivada hasta verificar la versión del programa y su IDL.

## Aislamiento

- Una PDA nueva `TacticalPractice` por firmante: `findProgramAddressSync([Buffer.from("tactical_practice_v1"), authority.toBuffer()], PROGRAM_ID)`. El ID del programa no cambia. No hay migración de cuentas.
- En el ER, solo se escribe `practice`. Se exige la firma directa de `authority`, la PDA canónica y `practice.authority == authority`. No se usan sesiones, `Player`, `Arena`, `DuelSlot`, cartas de colección, vault, cuentas SPL, VRF ni cranks. Sin argumento `stake`, depósitos, pagos, reservas ni estadísticas. El alta y la delegación requieren SOL de prueba del firmante para renta y comisiones; no las patrocina la arena.
- El bot es **predecible** y el propietario decide cuándo pedir el cierre. Se pueden abandonar rondas. No usar estos resultados para premios, clasificación o partidas con fichas. No enviar `start_duel_vs_bot` con apuesta cero ni usar el flujo clásico como fallback.

## Interfaz Anchor

Nombres Rust/IDL, argumentos en orden Borsh. Usar enteros de 64 bits sin convertirlos a `number`. Todas las instrucciones requieren la firma de `authority`.

| Red | Instrucción | Cuentas en orden |
| --- | --- | --- |
| Base | `init_tactical_practice()` | `authority` (paga, mutable), `practice` (mutable), `system_program` |
| Base | `delegate_tactical_practice()` | `authority`, `buffer_practice`, `delegation_record_practice`, `delegation_metadata_practice`, `practice` (las cinco mutables), `owner_program`, `delegation_program`, `system_program`; opcionalmente el validador ER como primera cuenta adicional de lectura |
| ER | `start_tactical_practice(round_id: u64, picks: [PracticePick; 3])` | `TacticalRound` |
| ER | `play_tactical_move(round_id: u64, kind: u8, index: u8)` | `TacticalRound` |
| ER | `finish_tactical_practice(round_id: u64)` | `TacticalRound` |

En la delegación, derivar `buffer_practice` con `["buffer", practice]` bajo el programa del juego; `delegation_record_practice` y `delegation_metadata_practice` con `["delegation", practice]` y `["delegation-metadata", practice]` bajo el programa de delegación. Fijar el mismo validador que sirve los precios y esperar a que la PDA esté disponible en el ER.

`TacticalRound` = `authority` (firmante), `practice` (mutable), `feeds` (grupo de solo lectura: `sol_feed`, `btc_feed`, `eth_feed`, `bonk_feed`, `pepe_feed`, en el orden de `oracle::FEEDS`). Ni precios, ni tiempo, ni puntos se reciben como argumentos.

### Flujo de una ronda

1. Leer `practice` del ER. Enviar `round_id = practice.round_id + 1` (primera ronda: `1`) y tres `PracticePick { asset: u8, direction: i8 }`. Los activos son **distintos**: `0 SOL`, `1 BTC`, `2 ETH`, `3 BONK`, `4 PEPE`. Dirección `1` LONG o `-1` SHORT. Todas las cartas son comunes virtuales. El bot se genera al iniciar y no usa poderes.
2. Usar el mismo `round_id` para cada acción y para cerrar. La hora válida es `Clock.unix_timestamp - start_ts` en segundos del ER, sin pausa ni aceleración. `index` es **posición en `picks` (0..2)**, no activo ni índice de colección.
   - `kind = 1` giro: una vez, de `30` a `34` inclusive. Invierte la dirección de una carta. Para mantener, no enviar nada.
   - `kind = 2` poder: una vez, de `0` a `59` inclusive. Se permite combinar ambos movimientos en la misma carta y en el mismo segundo. Respetar el orden de `moves`, incluso si coinciden los segundos.
3. Cerrar manualmente de `60` a `70` inclusive. Un fallo de lectura (p. ej. precio caducado) permite reintentar dentro del plazo. Si pasan más de 70 s se puede cerrar como nula sin leer precios o empezar la ronda siguiente directamente. Las cuentas de `TacticalRound` siguen siendo obligatorias. Solo se conserva la ronda más reciente.

### Estado y replay

`TacticalPractice` ocupa 260 bytes incluido el discriminador. Campos en orden:

```text
authority: Pubkey, round_id: u64, status: u8,
start_ts: i64, start_price: [i64; 5],
picks: [PracticePick; 3], bot: [PracticePick; 3],
moves: [PracticeMove; 2],
end_ts: i64, end_price: [i64; 5],
score_a: i64, score_b: i64, winner: u8

PracticeMove = { kind: u8, index: u8, elapsed_s: u8, prices: [i64; 5] }
```

`status`: `0` inicial, `1` en curso, `2` terminada. Solo al terminar interpretar `winner`: `0` empate, `1` jugador, `2` bot, `3` fuera de plazo, `4` precios anómalos. Una nula tiene ambos marcadores en cero. `moves` con `kind = 0` se ignoran. `picks` contiene las direcciones **iniciales**. Los precios son los enteros crudos de cada captura, no los ticks aproximados de la interfaz.

Cada acción cierra solo el tramo de la carta elegida al precio guardado en `moves`. Sumar `duel::card_damage` en centésimas de punto, con división entera hacia cero. Aplicar el efecto que ya estaba activo a ese tramo y recién entonces activar la nueva acción. El giro no desactiva el poder. Las cartas intactas y el bot puntúan de inicio a fin sin redondeos intermedios.

| Poder | Efecto en tramos posteriores, con daño `d` |
| --- | --- |
| SOL | Si `d < 0`, `d / 2` |
| BTC | Si `d > 0`, `d * 3 / 2` |
| ETH | Invertir la dirección una vez |
| BONK | `d * 2` en ambos sentidos |
| PEPE | Si `d < 0`, `min(0, d + 500)` por tramo |

Vector de paridad: PEPE LONG `40000 → 40040` (poder) `→ 40000` (giro) `→ 40040` (fin) da `1000 - 499 - 500 = 1` centésima. Para reconstruir con `tacticalScore` usar las capturas de la cuenta en orden, no buscar por segundo de reloj: dos movimientos pueden compartir segundo y tener precios distintos.

Cada captura usa las validaciones de `oracle::read_price`. El inicio exige las cinco bandas válidas; cada acción y cierre compara los cinco precios con el inicio **y con cada acción anterior** mediante `oracle::can_score` (máximo 5 %). Una anomalía de banda o movimiento rechaza la acción sin consumirla; al cierre anula la ronda.

## Verificación y pendientes

Desde la raíz, con Rust 1.89:

```sh
cargo test --locked --lib
cargo test --locked --lib --features idl-build
cargo fmt --all -- --check
```

Las pruebas nativas cubren puntuación, acciones, ventanas, reintentos, anulación y validación de firma/PDA/discriminador por Anchor. `idl-build` permite inspeccionar la interfaz generada en memoria. No se han enviado transacciones ni actualizado el IDL del cliente.

Pendiente antes de habilitarlo: compilar y comprobar tamaño, pila y cómputo de SBF v3; validar en MagicSVM la delegación, lectura de feeds y regresión de partidas con fichas; comprobar el flujo completo en el ER de devnet con una versión que incluya estas instrucciones. El alta no incluye una instrucción específica para cerrar la PDA y recuperar su renta.
