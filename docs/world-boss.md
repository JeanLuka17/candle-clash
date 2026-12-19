# World Boss v1 — contrato del cliente

**18 dic 2026: implementado y probado en MagicSVM local; aún sin desplegar en devnet.**
Ver [actualización, smoke y auditoría de recibos](world-boss-client.md).
Usar el IDL del programa que contenga estas instrucciones. Enteros Borsh LE (`bigint`/BN para
64 bits), `bool` de un byte, arrays fijos sin prefijo, `Pubkey` de 32 bytes. Los discriminadores
Anchor de cuentas e instrucciones ocupan 8 bytes. Los nombres siguientes son los del IDL Rust.

## PDA y alta

- `WorldBoss`: `["world_boss_v1", event_id:u64 LE]`. Un evento por ID positivo.
- `BossContribution`: `["boss_contribution_v1", event_id:u64 LE, authority:Pubkey]`.
- Cada jugador firma directamente, sin sesión, con la misma wallet en ambas redes.
  No se necesitan cuentas Player, Arena, SPL ni cUSDC. Renta y comisiones en SOL de prueba.

Instrucciones en orden de cuentas (`s` firma, `w` mutable; resto lectura):

| Red | Instrucción y argumentos Borsh | Cuentas |
| --- | --- | --- |
| Base | `init_world_boss(event_id:u64, validator:Pubkey, operator:Pubkey)` | `authority` sw, `program_data`, `boss` w, `system_program` |
| Base | `delegate_world_boss(event_id:u64)` | `authority` sw, delegación de `boss` |
| Base | `init_boss_contribution(event_id:u64)` | `authority` sw, `boss`, `contribution` w, `system_program` |
| Base | `delegate_boss_contribution(event_id:u64)` | `authority` sw, delegación de `contribution` |
| ER | `request_boss_round(round_id:u64)` | `authority` sw, `boss` w, `oracle_queue` w, `program_identity`, `vrf_program`, `slot_hashes`, `system_program` |
| ER | `commit_boss_prediction(round_id:u64, directions:[i8;3])` | `authority` s, `boss` w, `contribution` w |
| ER | `sync_boss_contribution()` | `boss` w, `contribution` w |
| ER | `expire_boss_round(round_id:u64)` | `boss` w |
| ER interno | `boss_round_callback(randomness:[u8;32], round_id:u64)` | `vrf_program_identity` s, `boss` w, `crank` w, `vault` w, `magic_program`, `hydra_program` |
| ER interno | `crank_boss_round(round_id:u64)` | `boss` w, `feeds` (SOL, BTC, ETH, BONK, PEPE), `instructions_sysvar` |

Solo en `init_world_boss`, `authority` es la autoridad de actualización del programa,
verificada contra `program_data` (PDA `[PROGRAM_ID]` bajo BPF Upgradeable Loader).
Financia el alta y la renta de 12 cranks. `operator` queda como `boss.authority`: firma
`delegate_world_boss` y `request_boss_round`, y paga las solicitudes VRF. Las demás
firmas `authority` corresponden al jugador. `sync` y `expire` solo necesitan el pagador de la tx.

Discriminadores de instrucción (hex en orden de transmisión, seguidos de argumentos Borsh):

```text
init_world_boss             029ab179248bd09e
delegate_world_boss         7634b659e6440bf5
init_boss_contribution      f0c783a3d2171748
delegate_boss_contribution  a18d08a063f6d60b
request_boss_round          fcee62c20248a2bb
boss_round_callback         290ab4c62a4617ee
commit_boss_prediction      096b972213f73a21
sync_boss_contribution      eb120ab9972bb3eb
expire_boss_round           501071d7f2a250a5
crank_boss_round            e397b5b44ab53dea
```

Para delegar `X`: `buffer_X` w, `delegation_record_X` w, `delegation_metadata_X` w, `X` w,
`owner_program`, `delegation_program`, `system_program`. La PDA de buffer usa `["buffer", X]`
bajo el programa del juego. Las otras dos usan `["delegation", X]`, `["delegation-metadata", X]`
bajo el programa de delegación. Se fija `validator` desde el evento. Esperar a que el jefe
esté delegado antes del alta de jugadores. Se pueden agrupar alta y delegación de la wallet.

## Flujo

`status`: 0 listo, 1 pendiente VRF, 2 convocatoria, 3 combate, 4 ronda liquidada,
5 ronda nula, 6 jefe derrotado, 7 evento terminado sin victoria. Solo la autoridad solicita
`round_id = boss.round_id + 1` desde 0/4/5 (primera ronda 1; máximo 12).
La VRF elige tres `assets` distintos (0 SOL, 1 BTC, 2 ETH, 3 BONK, 4 PEPE) y `attack`.
Dentro de `status == 2` y antes de `locks_at`, enviar exactamente tres direcciones
en el orden de `assets`: +1 LONG, -1 SHORT. Una única predicción pública e irrevocable
por wallet/ronda. Si `contribution.round_id == boss.round_id` ya está registrada (ronda > 0).
El reloj del ER decide todos los plazos.

Hydra captura precios comunes de inicio y fin. Ningún cliente elige los precios ni el cierre.
Tras la liquidación cualquiera puede sincronizar una contribución; el siguiente compromiso de
esa wallet también sincroniza el anterior. La sincronización es idempotente. Ranking por
`total_damage` descendente y, a igualdad, bytes de `authority` ascendentes. `boss.top` contiene
los cinco mejores **sincronizados** con daño positivo. Para el ranking completo filtrar por
discriminador y evento, comprobar PDA y deduplicar por dirección, usando datos vivos del ER.

## Layout exacto (sin padding)

Los tamaños incluyen el discriminador, los campos de abajo no. El `event_id` está en el
offset 8 de ambas cuentas. `WorldBoss` mide **1036 bytes** y tiene discriminador
`[20,230,235,171,183,204,254,153]`. `BossContribution` mide **115 bytes** y tiene
discriminador `[193,20,186,110,182,212,206,146]`.

```text
WorldBoss:
  event_id:u64, authority:Pubkey, validator:Pubkey, max_hp:u32, hp:u32,
  status:u8, round_id:u64, phase:u8, attack:u8, assets:[u8;3],
  requested_at:i64, locks_at:i64, start_ts:i64, end_ts:i64,
  start_price:[i64;5], end_price:[i64;5], crank:Pubkey,
  participants:u16, counts:[u16;8], round_damage:u32,
  results:[BossResult;12], top:[BossRank;5]

BossResult: valid:bool, damage:[u32;8], bonus:[u16;8]
BossRank: authority:Pubkey, total_damage:u32

BossContribution:
  event_id:u64, authority:Pubkey, validator:Pubkey, round_id:u64,
  directions:[i8;3], ordinal:u16, settled_round_id:u64, last_damage:u32,
  total_damage:u32, rounds_played:u8, xp:u32, badge:bool
```

`round_id` de la contribución es su último compromiso (0 si ninguno). `last_damage` corresponde
a `settled_round_id`, que se actualiza también al sincronizar una nula. Un recibo de la ronda `r`
está cerrado si `r > 0` y (`r < boss.round_id` o `r == boss.round_id` con `status` 4–7).
Si además `r > settled_round_id`, se puede sincronizar; `sync` antes de tiempo o repetido no suma.
Leer `results[r - 1]` **solo al cerrar**, porque `valid=false` también es el valor inicial.
La PDA conserva los 12 recibos, pero solo las capturas y patrón de la ronda actual o más reciente.
`top` se rellena con ceros; omitir filas con daño 0. Comparar bytes de wallet, no strings Base58.

## Reloj, caducidad y seguridad

- Tiempos Unix en segundos del ER. La VRF debe llegar en `[requested_at, requested_at+30)`.
  Tras un timeout, cualquiera puede enviar `expire_boss_round` a partir de +30; la ronda se
  consume y la siguiente lleva otro ID. Una entrega tardía o duplicada no reabre la ronda.
- La callback autenticada abre 20 s para comprometer, fija `locks_at`, `start_ts = locks_at+10`
  y `end_ts = start_ts+60`. Los 10 s intermedios cubren la antigüedad máxima del oráculo:
  incluso el `publish_time` más antiguo aceptado será posterior al último compromiso permitido.
  El estado 2 durante ese intervalo significa **bloqueado** si `now >= locks_at`.
- El crank por evento/ronda arranca unos 20 s después de la callback; programa 90 intentos
  separados por 100 slots. Solo cuentan los primeros ticks válidos de Hydra en
  `[start_ts,start_ts+3]` y `[end_ts,end_ts+3]`, sin desplazar el segundo objetivo por retrasos.
  La cadencia en slots es estimada. Un feed ilegible o caducado permite reintentar. Las cinco
  cuentas deben pasar `oracle::read_price`; fuera de banda o movimiento absoluto >5 % en
  cualquiera anula la ronda. Si falta la captura, Hydra o `expire_boss_round` pueden anular
  después de `objetivo+3` (estricto). No hay cierre manual que otorgue puntos.
- VRF usa `DEFAULT_EPHEMERAL_QUEUE`, PDA `["identity"]` del juego y `#[vrf_callback]`.
  Hydra deriva `["crank", boss, seed]` bajo su programa efímero; `seed` son 32 bytes:
  `"boss"` + `round_id` LE + 20 ceros. Se valida el `Trigger` de Hydra en el sysvar,
  su posición y la PDA exacta. El cliente no debe emitir las dos instrucciones internas.

## Puntuación y recompensa

- HP inicial 12 000. Máximo 1024 predicciones por ronda. Fase al solicitar: 1 si HP >8000,
  2 si HP >4000, 3 en otro caso. VRF: activos de `duel::bot_deck(randomness)`,
  ataque `randomness[31] % 3`. Ni activos, ni multiplicadores, ni puntos son argumentos.
- Para cada posición aplicar `duel::card_damage` de rareza común a los precios crudos de
  su activo. División entera hacia cero: `m = (fin-inicio)*1_000_000/inicio`;
  `d = max(0, m*dirección*potencia/10_000)`. Potencias por activo:
  `[14400,14200,14000,10400,10000]`. Solo `d > 0` cuenta como acierto.
- **0, punto débil**: duplicar `d` del primer activo y sumar. **1, escudo**: la suma vale
  cero con menos de dos aciertos. **2, furia**: duplicar la suma con tres aciertos; en otro
  caso dividirla entre dos. Después multiplicar por `(phase+3)` y dividir entre 4. Tope
  de 2000 por predicción. El daño acreditado está en unidades de HP, sin decimales.
- Máscara 0–7: bit `i` a 1 si `directions[i] == 1`, a 0 si `-1`. `ordinal` es el índice
  desde cero dentro de `counts[mask]` al comprometer. El crank calcula las ocho puntuaciones y
  aplica `round_damage = min(hp, daño bruto total)` una vez. El reparto proporcional usa
  diferencias de los acumulados redondeados hacia abajo por máscara ascendente; en cada grupo
  el residuo da un HP adicional a los primeros ordinales. Así la suma de recibos coincide
  exactamente con el HP retirado, incluso en el golpe final y con sincronizaciones desordenadas.
- Para un recibo válido cerrado, daño de la wallet = `damage[mask] + (ordinal < bonus[mask] ? 1 : 0)`.
  Añadirlo al total local **solo** si está pendiente de sincronización. Cada ronda válida
  jugada da `10 + floor(daño/10)` XP; `badge` se desbloquea al acumular 1000 de daño en el
  evento. Una nula no da daño, ronda jugada ni XP. Son datos cosméticos, sin pagos ni canje.

Ejemplo de paridad: fase 1, ataque 0, activos `[0,1,2]`, los tres suben 1 punto básico.
`[1,-1,-1]` (máscara 1) causa 288; `[1,1,1]` (máscara 7) causa 570.
Sin exceso de daño, sus XP son 38 y 67. Para enviar la primera predicción en ronda 1:
`096b972213f73a21 0100000000000000 01 ff ff` (hex).

## Validación

Desde la raíz con Rust 1.89:

```sh
cargo test --locked --lib
cargo test --locked --lib --features idl-build
cargo fmt --all -- --check
```

`programs/candle-clash/src/world_boss/tests.rs` cubre restricciones Anchor de firma, PDA,
discriminador y callback VRF, orden de cuentas de Hydra, límites de reloj, reintentos,
capturas anómalas, caducidad, repetición, fases, ranking y reparto con 1024 wallets simuladas.
Los tests nativos inyectan reloj y precios en la lógica. No simulan la ejecución de CPI en SBF.

**Validación local del 18 dic:** 32 pruebas nativas aprobadas, 35 al habilitar `idl-build`.
Se compiló el binario SBPFv3 (752 848 bytes, `e_flags = 3`) y se ejecutaron **52 pruebas
MagicSVM, 0 fallos**, incluida `hydra_settles_two_predictions_and_sync_credits_each_wallet_once`.
Reproducir tras [compilar el programa](world-boss-client.md):

```sh
cargo +stable test --locked --manifest-path tests-magicsvm-rs/Cargo.toml
node app/scripts/smoke-world-boss.mjs --check-idl
node app/scripts/smoke-world-boss.mjs --preflight
```

La prueba integrada usa ProgramData local, la delegación de ambas PDA, VRF determinista,
precios y reloj controlados y el `Trigger` de Hydra. Rechaza una predicción duplicada,
otra al cierre, una callback no autorizada, una llamada directa y una instrucción adicional
tras el `Trigger`. Dos participantes causan 1 644 de daño; el saldo final es 10 356 HP.
Sincronizar en orden inverso y repetir no duplica daño, XP ni insignias. Las cuentas
financieras comparadas quedan idénticas. No se han medido CU ni concurrencia en devnet.

**Bloqueo de despliegue:** el binario de base en el slot 534 089 250 no coincide con la
compilación local. El programa necesita 241 304 bytes más de capacidad y la firma de su
autoridad de actualización. No configurar un evento público con la compilación anterior.

**Prueba posterior en devnet**, solo con una versión que ya contenga esta API:

1. Tras el smoke automático de dos wallets, para probar también el reparto por ordinal,
   crear un evento con operador de prueba y el validador que sirve los cinco feeds.
   Verificar la delegación y los 12 000 HP en el ER. Dar de alta tres wallets en ese ER.
2. Solicitar ronda 1 y observar la callback real, el patrón y la dirección del crank.
   Comprometer dos predicciones iguales y otra opuesta. Verificar que repetir la primera
   o intentar cambiarla falla, y que el contador queda en tres.
3. Esperar ambas capturas automáticas; comprobar `start_price`, `end_price`, recibos y HP.
   Sincronizar en orden inverso, repetir un `sync` y verificar que no varían XP, daño ni top.
   La suma del daño de las tres wallets debe coincidir con el HP retirado.
4. Repetir dejando una contribución sin sincronizar hasta su próxima predicción.
   Verificar que el estado de las partidas con fichas no ha cambiado. El script
   `app/scripts/smoke-devnet.mjs` ejecuta operaciones financieras y no sirve para este flujo.
