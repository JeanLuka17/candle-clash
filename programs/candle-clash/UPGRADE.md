# Reservas de reembolsos (cUSDC)

La versión anterior solo contabilizaba los duelos. Tras la migración, en unidades
base de cUSDC, el invariante en el ER es:

```text
Arena.committed = 2 × Σ stake de duelos PENDING_VRF y RUNNING
                + Σ Player.owed
                + PACK_PRICE × número de Player.pending_pack
vault_ata.amount >= Arena.committed
```

## Orden del cambio

Antes del despliegue, comprobar la capacidad de `ProgramData` y ampliarla si
hace falta. El artefacto SBPF v3 probado mide 504.808 bytes (antes 490.632);
usar el tamaño real del binario que se va a publicar.

1. Publicar primero el cliente con el nuevo IDL. `open_pack` y `claim_owed`
   añaden la Arena writable **al final** (después de `system_program` y
   `session_token`, respectivamente). En `cancel_pack` solo cambia el permiso
   de la Arena a writable. El binario anterior acepta estas metas. Después del
   upgrade, los clientes con IDL en caché deben actualizarse para esas tres
   instrucciones. El cliente con IDL nuevo no corrige por sí solo la contabilidad.
2. Parar el tráfico de juego durante el cambio. Dejar terminar los callbacks
   de sobres, cancelar los pendientes tras el timeout y cobrar deudas cuando
   sea posible. Inventariar los `Player` con `owed > 0` o `pending_pack` en el
   **ER** (incluir cuentas que hayan vuelto a base y deban redelegarse).
   Verificar la cobertura del vault con la fórmula anterior y aportar el
   faltante si lo hay. Un callback antiguo de sobre no incluye la Arena:
   después del cambio fallará y el jugador podrá usar `cancel_pack` tras 30 s.
3. Con el programa actualizado en el ER, ejecutar `reserve_legacy_refunds`
   por cada jugador pendiente: sin argumentos, cuentas `player` y `arena`
   writable, sin firma del jugador. Es idempotente, no transfiere tokens y
   no necesita la cuenta de juego. El programa también importa automáticamente
   al iniciar o expirar un duelo, abrir/cancelar un sobre o cobrar una deuda.
   No depender solo de la importación automática: otros jugadores podrían
   gastar saldo aún no registrado. Volver a verificar ambas condiciones del
   invariante antes de reabrir. Actualizar también el IDL publicado.

Se conservan los tamaños, discriminadores y PDA. El bit 63 de `pack_request_id`
separa los identificadores nuevos de los antiguos y marca la importación del
jugador; tratarlo como `u64` opaco (`bigint` en JS). El contador anterior
empezaba en cero y se presupone inferior a `2^63`. No alternar binarios tras
iniciar la migración: el anterior no mantiene las reservas ni interpreta la
marca. Un rollback requiere reconciliar primero las obligaciones y sus marcas.
