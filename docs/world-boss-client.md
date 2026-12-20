# World Boss · cliente y prueba de devnet

**18 dic 2026:** cliente ES/EN e integración de dos participantes probados en local.
El programa con World Boss aún no está en devnet. El menú viene desactivado.
Dejar `VITE_WORLD_BOSS_EVENT` sin definir en producción hasta completar la prueba real.
El contrato y las reglas están en [world-boss.md](world-boss.md).

## 1. Compilar y comprobar la interfaz sin RPC

Desde la raíz, con Node 24, Yarn 1, Rust 1.89, Anchor 1.0.2 y plataforma Solana v1.56:

```sh
yarn --cwd app install --frozen-lockfile
anchor idl build -p candle_clash -o target/idl/candle_clash.json
cargo build-sbf --manifest-path programs/candle-clash/Cargo.toml \
  --arch v3 --tools-version v1.56 --sbf-out-dir target/deploy
cargo test --locked --lib
cargo +stable test --locked --manifest-path tests-magicsvm-rs/Cargo.toml
node app/scripts/smoke-world-boss.mjs --check-idl target/idl/candle_clash.json
```

El script carga en memoria el mismo `app/src/lib/worldBoss.ts` que usa Vite. Contrasta
los bytes Borsh de las ocho instrucciones públicas, cuentas, permisos, direcciones fijas
y semillas de PDA con el IDL compilado. Comprueba la presencia de las dos instrucciones
internas de VRF/Hydra, sin emitirlas. También decodifica vectores de ABI de `WorldBoss`
(1036 bytes) y `BossContribution` (115), incluyendo enteros de 64 bits, direcciones
con signo, ranking, ventanas y recibos. Comprueba el reparto de daño con el caso de
MagicSVM y otro de exceso de daño. Compara cada cuenta, tipo, instrucción y error del
IDL financiero de la web con el nuevo, sin sobrescribirlo.

## 2. Verificar y actualizar el programa existente

**Solo lectura**, sin firmante:

```sh
export BASE_RPC=https://rpc.magicblock.app/devnet
export PROGRAM_ID=3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6
node app/scripts/smoke-world-boss.mjs --preflight
```

El preflight valida el IDL, el formato SBPFv3, el génesis de devnet y el enlace del
programa a su ProgramData. Compara los bytes del ejecutable en base y estima la renta.
`baseBinaryMatches: false` es un diagnóstico: el comando no envía una actualización.

| Lectura del 18 dic 2026 | Valor |
|---|---|
| ProgramData | `FRKogoWZi7jXqEC6m3frCCoKALFMETNCpNm7VdFzMRpf` |
| Autoridad de actualización | `47HQ5KWdobXAbdku62Gg1cutQdPM8EWjhqNrXtWAsfrY` |
| Slot / capacidad | 534 089 250 / 511 544 bytes |
| Binario local | 752 848 bytes, SHA-256 `ed8c2a67fac535e350fe428d55569da321b1e2e80f39790b350e3741a16902ed` |
| Ampliación necesaria | 241 304 bytes; 621 357 800 lamports de renta adicional |
| Buffer temporal estimado | 1 939 008 475 lamports; prever en total unos 2,56 SOL de devnet más comisiones |

**Solo el titular de la autoridad**, en su equipo, tras comprobar la dirección, el
saldo y la compilación. Establecer `BOSS_UPGRADE_AUTHORITY` con la ruta local al
firmante. Agave 4.5.0 acepta el ID público para actualizar un programa existente y
amplía automáticamente ProgramData si hace falta. Se actualiza el programa completo,
incluidas las instrucciones de práctica táctica de esta rama. `scripts/deploy-devnet.sh`
también inicializa recursos financieros y no corresponde a esta operación.

```sh
set -eu
solana --version
solana program show "$PROGRAM_ID" --url "$BASE_RPC"
test "$(solana address --keypair "$BOSS_UPGRADE_AUTHORITY")" = 47HQ5KWdobXAbdku62Gg1cutQdPM8EWjhqNrXtWAsfrY
solana balance --keypair "$BOSS_UPGRADE_AUTHORITY" --url "$BASE_RPC"
solana program deploy target/deploy/candle_clash.so \
  --url "$BASE_RPC" --program-id "$PROGRAM_ID" --use-rpc \
  --keypair "$BOSS_UPGRADE_AUTHORITY" --upgrade-authority "$BOSS_UPGRADE_AUTHORITY"
node app/scripts/smoke-world-boss.mjs --preflight
```

Guardar la firma de actualización y verificar `baseBinaryMatches: true` antes de continuar.
La comparación no valida la caché del ER, la VRF, Hydra ni la compatibilidad de Phantom.
La actualización del ejecutable tampoco publica por sí sola el IDL en Program Metadata.

## 3. Preparar un evento de prueba

Los comandos siguientes son para el operador. Usar un **evento de prueba aislado**:
las rondas consumidas cuentan para el límite de 12. Sustituir `ID` por un entero decimal
positivo `u64`. La CLI usa `BASE_RPC`, `ER_RPC` y `ER_VALIDATOR` o los valores de devnet
de `app/src/lib/config.ts`. Las operaciones con firma verifican antes el IDL compilado
(`BOSS_IDL` o `target/idl/candle_clash.json`) y el génesis de Solana devnet.

| Comando tras `node app/scripts/smoke-world-boss.mjs` | Firma y efecto |
| --- | --- |
| `--init ID` | Base. `BOSS_UPGRADE_AUTHORITY` (ruta de la autoridad de actualización) designa a `BOSS_OPERATOR_ADDRESS` (dirección **pública**). Crea la PDA y financia la renta de los cranks. |
| `--delegate ID` | Base. `BOSS_OPERATOR` (ruta del operador designado) delega la PDA al validador del evento. Si ya está delegada, verifica la lectura en el ER. |
| `--status ID` | Solo lectura. Comprueba delegación, propietario, validador y layout. Muestra reloj/slot del ER, operador, ronda, estado, HP y participantes. |
| `--request ID` | ER. `BOSS_OPERATOR` solicita una ronda VRF para jugadores de la web ya inscritos. Solo desde listo, resuelta o nula. |

`--init` y `--delegate` son pasos separados: el operador no necesita la autoridad de
actualización para delegar ni abrir rondas. Las rutas de firma son archivos JSON de
Solana específicos de devnet, suministrados explícitamente al proceso correspondiente.
Las cuentas necesitan SOL de prueba para renta y comisiones. La CLI no despliega,
no financia wallets ni solicita apuestas, depósitos, sesiones o instrucciones SPL.

Ejemplo con `BOSS_OPERATOR` y `BOSS_UPGRADE_AUTHORITY` ya definidos como rutas locales.
Elegir un ID de prueba nuevo y usarlo en todos los pasos:

```sh
export ID=2026121801
export BOSS_OPERATOR_ADDRESS="$(solana address --keypair "$BOSS_OPERATOR")"
node app/scripts/smoke-world-boss.mjs --init "$ID"
unset BOSS_UPGRADE_AUTHORITY
node app/scripts/smoke-world-boss.mjs --delegate "$ID"
node app/scripts/smoke-world-boss.mjs --status "$ID"
```

## 4. Smoke test con participantes simultáneos

Con el evento delegado y en reposo, configurar `BOSS_OPERATOR` y `BOSS_PLAYERS`
(rutas de al menos dos wallets distintas, separadas por comas). `BOSS_MAX_ROUNDS`
limita las rondas que se pueden abrir en esa ejecución (1 por defecto, máximo 12).
`--run` ya solicita la ronda: no ejecutar `--request` antes ni durante esta prueba.

```sh
node app/scripts/smoke-world-boss.mjs --run "$ID"
node app/scripts/smoke-world-boss.mjs --audit "$ID"
```

`--run` da de alta y delega las contribuciones que faltan. Espera la callback VRF,
envía las predicciones concurrentemente en la misma ventana y exige que una segunda
predicción distinta de la primera wallet falle con `BossAlreadyCommitted` (6044).
Un timeout o un error RPC no cuentan como rechazo válido. Tras la liquidación real
de Hydra, sincroniza los recibos y repite una sincronización con otro pagador. Compara
los deltas de HP, daño, rondas jugadas y XP, la insignia y el top 5. Imprime enlaces
a las transacciones confirmadas.

`--audit` (también `node app/scripts/smoke-world-boss.mjs ID`) **solo lee**. Requiere
una última ronda válida con al menos dos participantes y recibos sincronizados.
Filtra por discriminador y evento en el ER, valida las PDA y ordinales, deduplica por
dirección, ordena por daño y bytes de wallet y contrasta el top 5 y el daño acumulado
con los HP retirados. Recalcula la última ronda a partir de ambas capturas de precios,
el ataque, la fase y los recuentos de las ocho combinaciones. Para el XP histórico comprueba los límites del redondeo por
ronda; el delta exacto y los reintentos se comprueban con `--run`.

La insignia exige 1000 de daño acumulado. Si los movimientos reales no bastan, el
smoke termina sin `PASS`; se puede continuar con las mismas wallets y rondas restantes.
Una ronda nula tampoco acredita el flujo. Para el evento público, usar otro ID con
sus propios `--init`, `--delegate` y `--status`.

## 5. Probar con Phantom y activar el evento público

1. En una instancia local, ejecutar `VITE_WORLD_BOSS_EVENT="$ID" yarn --cwd app dev`
   para el evento de prueba delegado con rondas disponibles. Los RPC y el validador
   (`VITE_BASE_RPC`, `VITE_ER_RPC`, `VITE_ER_VALIDATOR`) deben coincidir con la CLI.
   Sin ID válido no hay entrada habilitada. Sin verificación de la PDA no hay firmas.
   El enlace `#world-boss=ID` solo reabre el evento configurado al reconectar la wallet.
2. Abrir **Arcade → Jefe mundial / World Boss**. Como invitado, comprobar el HP y
   el ranking del ER. Conectar Phantom en devnet, firmar el alta en base y esperar
   la delegación. Registrar las wallets **antes** de solicitar la ronda.
3. El operador solicita VRF desde la pantalla o con `--request`. Cada wallet tiene
   20 s para firmar una predicción pública irreversible: tres LONG/SHORT en el orden
   sorteado. La firma es directa en el ER; comprobar en Phantom la aceptación y la
   confirmación en el ER, ya que la simulación de la wallet puede usar la red base.
4. Verificar el bloqueo, los 10 s hasta la captura inicial, los 60 s de combate y el
   cierre por Hydra. El contador parte del reloj del ER. Si faltan VRF o capturas,
   la única salida manual vencido el plazo es anular la ronda.
5. Sincronizar el resultado y recargar. Contrastar daño, XP e insignia con la PDA
   de la wallet y el top 5 con `boss.top`. Son recompensas del evento, sin crédito
   local al perfil de Arcade. Cambiar de cuenta descarta el borrador y el recibo
   anterior. Una lectura fallida deshabilita las acciones hasta volver a verificar.
6. Conservar las firmas y los resultados de `--run` y `--audit`. Crear y delegar un ID
   distinto para el evento público, verificar `--status` con 12 000 HP y ronda 0, y
   configurar únicamente ese ID en `VITE_WORLD_BOSS_EVENT` al compilar la web.
