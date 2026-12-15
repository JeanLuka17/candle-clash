# Rareza basada en volatilidad — análisis (Día 6b)

> Propuesta para discutir. **El programa no cambió.** Todo se reproduce con
> `python3 analysis/volatility.py --offline` (datos en `analysis/data/`) o sin `--offline`
> para volver a descargar CoinGecko. `analysis/sample_er.py` graba el oracle del ER.

## TL;DR

Hoy todas las cartas de una rareza tienen el mismo poder. Pero en un duelo de 60 s PEPE se mueve ~40 %
más que SOL, BTC y ETH (BONK ~15 % más), así que hacen más daño y **deciden más duelos**: una PEPE común
decide el 34 % de los duelos en los que juega, contra el 20 % de una BTC.

Propuesta: poder ∝ 1 / (movimiento típico en 60 s), con el activo más volátil anclado en ×1,00:

| Activo | Factor | Común | Rara | Épica | Legendaria |
|---|---|---|---|---|---|
| SOL  | 1,44 | 14 400 | 18 000 | 21 600 | 28 800 |
| BTC  | 1,42 | 14 200 | 17 700 | 21 300 | 28 300 |
| ETH  | 1,40 | 14 000 | 17 500 | 21 000 | 28 000 |
| BONK | 1,04 | 10 400 | 13 000 | 15 600 | 20 900 |
| PEPE | 1,00 | 10 000 | 12 500 | 15 000 | 20 000 |

(`power_bps`; hoy: 10 000 / 12 500 / 15 000 / 20 000 para todos. La proporción entre rarezas no cambia.)

Con esta tabla, el % de duelos que decide cada carta pasa de **20–34 %** a **22–30 %** con los datos de
30 días, y de **20–30 %** a **23–27 %** con los movimientos reales del ER. El daño medio por carta
queda parejo: 8,1–9,9 pts frente a 6,6–9,8 hoy (datos de 30 días).

## Datos

| Fuente | Qué es | Para qué |
|---|---|---|
| CoinGecko, 30 días, por hora | 721 precios por activo, 15 nov → 15 dic 2026 | estimación principal (lo pedido) |
| CoinGecko, 90 días, por hora | control de estabilidad | ¿el resultado depende de la ventana? |
| CoinGecko, 1 día, cada 5 min | horizonte más corto | ¿escala bien a 60 s? |
| **Oracle del ER, 1 Hz, 25 min** | 1 499 lecturas de los 5 feeds, 1 439 ventanas de 60 s | exactamente los precios y el tamaño de tick que ve el programa |

La API histórica de Pyth (Benchmarks) ya no expone velas: el endpoint de TradingView devuelve 404.
Por eso los 30 días salen de CoinGecko, y la escala de 60 s se contrasta con el oracle real del ER.

![precios](charts/1_precios_30d.svg)

Ojo: la ventana de 30 días es un **desplome** (BTC −30 %, ETH −24 %, SOL −22 %, BONK −25 %,
PEPE −12 %). En ese régimen las majors están más volátiles de lo normal.

## Paso 1 — movimiento típico en 60 s

El daño de una carta es `trunc(move_bps × dirección × poder)`, y en 60 s el precio casi no tiene
tendencia: lo que importa es **cuánto se mueve**, no hacia dónde. Medí el *movimiento absoluto
medio* (MAR) en 60 s. Para los datos por hora o cada 5 min se reescala con √t (÷√60, ÷√5); en el
ER se mide directo. Uso MAR en vez de σ porque el daño suma movimientos y σ queda dominada por los
saltos raros: las σ también están en `data/results.json`.

| bps en 60 s | 30 d | 90 d | 1 d (5 min) | ER real |
|---|---|---|---|---|
| SOL  | 7,67 | 6,17 | 6,42 | 6,41 |
| BTC  | 7,04 | 4,53 | 7,07 | 6,87 |
| ETH  | 7,12 | 5,21 | 6,87 | 6,99 |
| BONK | 8,51 | 8,99 | 8,98 | 9,84 |
| PEPE | 10,23 | 10,09 | 8,67 | 9,19 |

![movimiento](charts/2_movimiento_60s.svg)

En todas las fuentes el orden es el mismo: las memecoins se mueven más (×1,2–2,2 según la ventana).

## Paso 2 — del movimiento al poder

`factor_a = 1 / MAR_a`, escalado para que **el factor más chico sea exactamente 1,00**.

¿Por qué anclar en el mínimo y no en el promedio? Por el **truncamiento entero** del programa. Si una
carta tiene poder < ×1,00, un movimiento de 1 bps da `trunc(1 × 0,97) = 0` de daño. Con la
normalización "media geométrica = 1", BONK y PEPE quedan en ×0,94 y ×0,79, y sus cartas que hacen
0 de daño suben del 8 % al **20 %** y del 10 % al **15 %**:

![daño cero](charts/6_dano_cero_hist30.svg)

Anclando en ×1,00 los puntajes suben en valor absoluto (el daño medio por carta, ~20 %). No importa: el pago es
ganador-se-lleva-todo, solo cuenta qué mazo suma más. Además hay algo menos de empates (4,9 % → 4,7 %).

## Paso 3 — ¿qué ventana? La mediana

Los factores cambian bastante según la ventana:

![estabilidad](charts/7_estabilidad.svg)

| factor | 30 d | 90 d | 1 d | ER real | **mediana** |
|---|---|---|---|---|---|
| SOL  | 1,33 | 1,63 | 1,40 | 1,53 | **1,44** |
| BTC  | 1,45 | 2,23 | 1,27 | 1,43 | **1,42** |
| ETH  | 1,44 | 1,94 | 1,31 | 1,41 | **1,40** |
| BONK | 1,20 | 1,12 | 1,00 | 1,00 | **1,04** |
| PEPE | 1,00 | 1,00 | 1,04 | 1,07 | **1,00** |

Con 90 días (antes del desplome) BTC sale en ×2,23. Con los 30 días del desplome sale en ×1,45. Una
tabla fija en el programa no puede seguir eso, así que propongo la **mediana de las cuatro ventanas**.
Ningún período domina, y el resultado casi coincide con lo medido en el ER real, que es lo que
vive el jugador.

![poder](charts/3_poder_comun.svg)

## Paso 4 — validación con simulación

200 000 duelos simulados por tabla con la misma aritmética entera que `duel.rs`. Cada duelo tiene
dos mazos de 3 activos distintos al azar, todas las cartas comunes y direcciones al azar. Uso dos
fuentes de movimientos de 60 s:

- **30 d reescalados:** se toma una hora al azar con el retorno conjunto de los 5 activos (así se
  conserva la correlación entre ellos), se escala a 60 s y se aplica a los precios crudos actuales
  (así se conserva el tick de BONK/PEPE).
- **ER real:** se toma una de las 1 439 ventanas reales de 60 s, con los enteros de inicio y fin
  tal como los leería el programa.

Métricas por activo:
- **daño medio** |por carta|;
- **% decisiva:** duelos en que invertir esa carta (LONG↔SHORT) cambia el ganador. Es la medida
  directa de "cuánto pesa la carta en el resultado".

| | daño medio (30 d) | % decisiva (30 d) | daño medio (ER) | % decisiva (ER) |
|---|---|---|---|---|
| **Actual** | 6,6 – 9,8 | 20 – 34 | 5,9 – 9,3 | 20 – 30 |
| **Propuesta (mediana)** | 8,1 – 9,9 | 22 – 30 | 8,1 – 9,4 | 23 – 27 |
| Solo 30 d, mínimo = 1 | 9,0 – 9,8 | 22 – 30 | 7,4 – 10,9 | 20 – 29 |
| α = 0,5 (mitad del ajuste) | 7,4 – 9,8 | 21 – 33 | 6,8 – 9,3 | 21 – 29 |

![decisiva 30d](charts/5_decisiva_hist30.svg)
![decisiva ER](charts/5_decisiva_er.svg)
![daño ER](charts/4_dano_medio_er.svg)

La propuesta es la que mejor equilibra con los datos del ER. Usar solo la ventana de 30 días ajusta
de más a las majors en el ER (BONK queda en 10,9 y SOL en 7,4).

## Lo que no se iguala (y por qué)

Aun con el mismo daño medio, PEPE sigue siendo algo más decisiva con los datos de 30 días (30 %
frente a 22–26 %); con el ER real la diferencia casi desaparece (23–27 % para todos). SOL, BTC y ETH se mueven muy correlacionados: si tu SOL LONG sube, la ETH LONG del bot
probablemente también, y se cancelan. Las memecoins tienen más movimiento propio, que no se cancela.
Igualar eso exigiría modelar correlaciones, y no vale la pena para un MVP.

## Alternativa de diseño

Si quieren que el activo volátil sea "alto riesgo, alta recompensa" en vez de neutro, la variante
**α = 0,5** aplica la mitad del ajuste (`factor = √factor_mediana`): SOL ×1,20, BTC ×1,19,
ETH ×1,18, BONK ×1,02, PEPE ×1,00. Reduce la brecha a la mitad sin borrarla. Las tablas completas
están en `data/results.json`.

## Para cuando se implemente (no ahora)

- `POWER_BPS_BY_RARITY` pasaría a `POWER_BPS[asset][rarity]` en `state.rs`, y `Card::new` ya lo
  usaría tanto para los sobres como para el mazo del bot. Todos los valores caben en `u16`
  (máximo 28 800).
- **Las cartas ya acuñadas guardan su `power_bps`**: no cambian solas. Hay que decidir si se migran
  (una instrucción que recalcule `power_bps` desde `asset` y `rarity`) o si se dejan como están.
- Como los factores derivan con el mercado, conviene que la tabla viva en una cuenta de
  configuración que la authority pueda actualizar (por ejemplo, cada semana con este script), en
  vez de constantes compiladas. Sería una cuenta nueva: la Arena ya está delegada y cambiar su
  layout obliga a migrarla.
- La UI debería mostrar el multiplicador real de cada carta (ya lo hace con `power_bps`) y quizás
  explicar "BTC pega más fuerte porque se mueve menos".

## Limitaciones

- 25 minutos de ER son una muestra chica y de un solo momento del día. Sirve para validar la escala
  de 60 s, no como estimación de largo plazo.
- Reescalar con √t asume un paseo aleatorio. A 60 s hay ruido de microestructura (los rebotes del
  oracle), y por eso el ER mide algo distinto que los datos por hora.
- La simulación usa mazos al azar con cartas comunes. Un jugador real elige cartas, y la rareza
  multiplica todo por igual, así que no cambia las conclusiones relativas.
