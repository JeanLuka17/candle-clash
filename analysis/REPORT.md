# Rareza basada en volatilidad — análisis (Día 6b)

> **Estado:** la tabla está aplicada en el programa desde el Día 6c. El Día 6d cambió la precisión
> del movimiento (bps enteros → centésimas de bps): ver [Precisión del movimiento](#día-6d--precisión-del-movimiento).
> Las simulaciones de abajo ya usan la precisión nueva; las cifras originales del Día 6b (con bps
> enteros) se citan entre paréntesis cuando cambian. Todo se reproduce con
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
30 días, y de **20–30 %** a **23–27 %** con los movimientos reales del ER (cifras del Día 6b, con bps
enteros; con centésimas de bps: 23–36 % → 26–31 % y 22–32 % → **26–28 %**).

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

El daño de una carta es `trunc(move × dirección × poder)`, y en 60 s el precio casi no tiene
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

¿Por qué anclar en el mínimo y no en el promedio? *(Día 6b, con bps enteros. Con centésimas de bps
este argumento ya no aplica: ver Día 6d. El ancla en ×1,00 se mantiene porque no cuesta nada.)*
Por el **truncamiento entero** del programa. Si una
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

Con centésimas de bps (el programa desde el Día 6d); daño en puntos:

| | daño medio (30 d) | % decisiva (30 d) | daño medio (ER) | % decisiva (ER) |
|---|---|---|---|---|
| **Uniforme (antes del 6c)** | 7,1 – 10,2 | 23 – 36 | 6,4 – 9,8 | 22 – 32 |
| **Propuesta (mediana, desplegada)** | 8,8 – 11,0 | 26 – 31 | 9,2 – 10,2 | 26 – 28 |
| Solo 30 d, mínimo = 1 | 10,2 – 10,2 | 26 – 30 | 8,5 – 11,8 | 23 – 31 |
| α = 0,5 (mitad del ajuste) | 8,4 – 10,2 | 24 – 33 | 7,7 – 10,0 | 24 – 30 |

(Día 6b, con bps enteros: uniforme 20–34 / 20–30 %, propuesta 22–30 / 23–27 %. Las conclusiones no
cambian.)

![decisiva 30d](charts/5_decisiva_hist30.svg)
![decisiva ER](charts/5_decisiva_er.svg)
![daño ER](charts/4_dano_medio_er.svg)

La propuesta es la que mejor equilibra con los datos del ER. Usar solo la ventana de 30 días ajusta
de más a las majors en el ER (BONK queda en 10,9 y SOL en 7,4).

## Día 6d — precisión del movimiento

**Problema.** El programa medía el movimiento en bps enteros y truncaba: en un minuto tranquilo,
un movimiento menor a 1 bps (BTC 45 371,35 → 45 367,29 es −0,895 bps) daba **0 de daño**.

**Cambio.** `move_cbps = (fin − inicio) × 1 000 000 / inicio`: centésimas de bps (0,0001 %), 100 veces
más fino. `daño = move_cbps × dirección × poder / 10 000`, en centésimas de punto (la UI lo muestra
como puntos con 2 decimales). Sigue siendo aritmética entera `i128` con operaciones checked; con
precios `i64` no hay overflow posible (probado en los extremos).

**Datos.** Además de los 25 min del Día 6b (mercado activo), grabé **20 min de mercado tranquilo**
(`data/er_samples_quiet.csv`, 1 199 lecturas, 1 139 ventanas de 60 s): el movimiento medio de
BTC/ETH en 60 s fue ~4,4 bps, frente a ~6,9 en la primera grabación.

**% de cartas comunes con 0 de daño** (tabla desplegada):

| | SOL | BTC | ETH | BONK | PEPE | empates |
|---|---|---|---|---|---|---|
| ER activo, bps enteros | 13 | 7 | 9 | 9 | 10 | 3,9 % |
| ER activo, centésimas | 0 | 0 | 0 | 4 | 2 | 1,3 % |
| ER tranquilo, bps enteros | 14 | 11 | 15 | 10 | 8 | 4,8 % |
| **ER tranquilo, centésimas** | **1** | **0** | **0** | **3** | **1** | **1,3 %** |
| 30 d reescalados, bps enteros | 11 | 14 | 13 | 8 | 10 | 4,7 % |
| 30 d reescalados, centésimas | 0 | 0 | 0 | 3 | 1 | 1,3 % |

![empates](charts/8_empates_resolucion.svg)
![daño cero](charts/9_dano_cero_resolucion.svg)

- El 0 que queda es real: el precio **no cambió** en el feed. BONK y PEPE tienen un tick grueso (el
  entero crudo es ~18 000 y ~35 000, así que 1 tick ≈ 0,55 y 0,29 bps) y a veces no se mueven en 60 s.
- El 1,3 % de empates que queda es estructural: los dos mazos tienen los mismos 3 activos con las
  mismas direcciones (1/10 × 1/8 ≈ 1,25 %).
- La carta decide más duelos (p. ej., ER activo: 23–27 % → 26–28 %), porque ya no hay cartas "muertas".

**¿Hay que reescalar la tabla de poder?** No.
- El poder es un multiplicador adimensional: el cambio de unidad multiplica todos los daños por 100 a
  la vez y el ganador no cambia. Solo cambian los puntos que se muestran (ahora con 2 decimales).
- El argumento del Paso 2 para anclar en ×1,00 (un poder < 1 truncaba los movimientos de 1 bps a 0)
  ya no aplica: con centésimas, anclar en el mínimo o en la media geométrica da el mismo % de daño
  cero (comprobado en las dos grabaciones del ER). El ancla se mantiene porque no cuesta nada.
- Los factores medidos en el ER tranquilo son SOL 1,69, BTC 1,86, ETH 1,93, BONK 1,30, PEPE 1,00:
  en un mercado quieto las majors se aquietan más que PEPE, y PEPE decide el 34 % de los duelos
  frente a 23–27 % del resto. Es una sola grabación de 20 min, así que **no cambié la tabla**; si se
  confirma con más muestras, sumarla a la mediana subiría algo el poder de las majors y de BONK.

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

## Notas de implementación (aplicadas en el Día 6c: la tabla se lee al puntuar, sin migrar cartas)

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

- 25 + 20 minutos de ER son una muestra chica, de dos momentos del mismo día. Sirve para validar la escala
  de 60 s, no como estimación de largo plazo.
- Reescalar con √t asume un paseo aleatorio. A 60 s hay ruido de microestructura (los rebotes del
  oracle), y por eso el ER mide algo distinto que los datos por hora.
- La simulación usa mazos al azar con cartas comunes. Un jugador real elige cartas, y la rareza
  multiplica todo por igual, así que no cambia las conclusiones relativas.
