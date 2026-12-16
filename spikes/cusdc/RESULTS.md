# Prueba cUSDC + eSPL en devnet (15 dic 2026, rama feature/cusdc)

Código: `spike.mjs` (cliente, `node spike.mjs <paso>`) y `program/` (programa desechable
`C69JC1wjLb4VGVLcbdaYk7fWZqia4iyKBSt7687YSTRP`, solo `spend` y `payout`). No es parte de la app.
Claves desechables en `~/keys/cusdc-spike/`; mint en `~/keys/cusdc-mint.json`.

| Qué | Valor |
|---|---|
| Mint cUSDC | `7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr`, 6 decimales, mint authority `47HQ…`, sin freeze. Sin metadata (Phantom lo muestra como token desconocido) |
| eSPL en devnet | `SPLxh1…` en el slot 519 326 342 (igual que la tabla del skill: `41476b7`, hasta #161) |
| Validador ER | `MAS1Dt9q…` (`getIdentity` de devnet-as) |
| Rent PDA de eSPL | `4Rvd…`, 13,76 SOL (fondeada) |

## Resultados

| # | Prueba | Resultado |
|---|---|---|
| 1 | Crear el mint con 47HQ + 2 `mintTo` | OK, 0,000561 SOL de 47HQ |
| 2 | Vault de una PDA del programa, fondeado desde el cliente: init + delegate del eATA de la PDA y depósito shuttle (ix 24) desde otra wallet al ATA de la PDA. La PDA no firma, sin CPI a eSPL | OK, saldo en el ER en 1,7 s; 0,0094 SOL (incluye crear el vault global del mint) |
| 3 | Depósito del jugador con `delegateSpl` por defecto (shuttle), 3 ix, 829 bytes | OK, saldo en el ER en 1,7 s; 0,006861 SOL |
| 4 | `approve` SPL en el ER firmado por el dueño (fee payer = session key, o la propia wallet) | OK las dos variantes, 123 CU, fee 0 |
| 5 | `spend` vía CPI firmado solo por la session key | OK, 7 760 CU; `delegated_amount` baja. Más que la allowance: rechazado (6001). Clave ajena: rechazado (6000) |
| 6 | `payout` desde el vault con `invoke_signed` (seeds de la PDA) en el ER | OK, 7 723 CU |
| 7 | Transferencia SPL directa de la session key, sin el programa | A un ATA no delegado: rechazada (`Account is immutable`). A otro ATA delegado: **OK** (riesgo confirmado, acotado por la allowance) |
| 8 | Duración del blockhash del ER (firmar y enviar después) | 5, 20 y 45 s: OK; 75 y 120 s: falla |
| 9 | `revoke` en el ER y luego `spend` | revoke OK; spend rechazado |
| 10 | Retiro shuttle por defecto (`withdrawSpl` 50) | OK, llega a base en 2,4 s; 0,003005 SOL |
| 11 | ATA del ER después del retiro | sigue delegado: approve, spend y payout funcionan |
| 12 | Volver a depositar sobre un ATA ya delegado (solo la ix shuttle) | OK, en el ER en 1,7 s, **conserva el delegate y la allowance** |

## Lo que cambia en el plan

- El vault de la Arena no necesita CPI a eSPL: se fondea desde un script (paso 2). El programa solo
  usa `anchor_spl::token::transfer` (modelo A puro).
- Ojo: antes del depósito, el ER muestra una copia de solo lectura del ATA de base con su saldo. La
  app debe leer el saldo "en la mesa" solo si el eATA está delegado (router `getDelegationStatus`
  del eATA, no del ATA).
- Un blockhash del ER dura entre 45 y 75 s: firmar base + ER juntos (`signAllTransactions`) es viable,
  porque el ATA aparece en el ER ~2 s después del depósito. No se probó con Phantom real.
- Riesgo confirmado de la allowance: tope chico (≤ 100 cUSDC) y `revoke` al retirar.
- Costo extra por jugador nuevo ~0,009 SOL (depósito 0,0069 + ATA); retirar 0,003 SOL.
