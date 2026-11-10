# Informe técnico: pruebas de carga y estrés con k6

**Aseguramiento de la Calidad del Software (ASCAS12) · Unidad 4 · Caso de estudio RutaSegura**

| Integrante | Código | Integrante | Código |
|---|---|---|---|
| Santiago Gómez Cano | 202220057 | Jeniffer Cano Sandoval | 202220293 |

**Resumen.** Probamos la API RutaSegura para saber si cumple sus SLO y hasta dónde aguanta. Todas las cifras de este informe salen de la carpeta `resultados/`. Con la configuración actual la API soporta unos 100 usuarios con margen, pero no llega a los 150 que se esperan en un cierre vial. Encontramos cinco causas: la fuga de memoria, el pool de conexiones, el login síncrono, la dependencia externa de ETA y las estadísticas calculadas en el hilo principal. No tocamos el código de la API: los defectos quedaron como venían y documentamos lo que medimos.

## Actividad 0. Entorno de ejecución

| Elemento | Valor |
|---|---|
| Procesador y núcleos | AMD Ryzen 7 7435HS, 8 núcleos y 16 hilos |
| Memoria RAM | 23,7 GiB |
| Sistema operativo | Windows 11 Pro (compilación 26300), Docker Engine 29.8.0 sobre WSL2 |
| Opción usada | Docker (API limitada a 1 CPU y 512 MB) |
| Versión de k6 | v1.3.0 |

**Prueba de humo.** La corrida oficial, `resultados/humo-2026-11-04T03-58-28.txt`, terminó con todos los umbrales en CUMPLE (ETA p95 de 893 ms).

**Ojo con esta prueba:** no siempre pasa, y es por cómo está armada. Solo toma 10 muestras de ETA, y el 8 % de esas respuestas tarda entre 1200 y 2000 ms (`api/src/server.js:175-176`). Además exige cero errores, aunque el proveedor simulado falla el 2 % de las veces (`server.js:178`). Con una simulación de esa lógica estimamos que incumple cerca del 52 % de las corridas, sin que haya ningún defecto nuevo. Guardamos todos los intentos: de 30 corridas pasaron 11 y fallaron 19 (63 %). De esas 19, 17 incumplieron el p95 de ETA y 6 tuvieron un 502 de ETA. Siguiendo el README, la corrimos antes de cada prueba y la repetimos hasta que pasara. Un ejemplo es `humo-2026-11-04T04-04-43.txt`, con ETA p95 de 1108 ms y 0 % de errores.

**Algo del entorno que nos cambió una proyección.** Dentro del contenedor, el `heap_size_limit` de Node es de 259 MB, aunque el contenedor tiene 512 MB. Esto afecta la proyección de la Actividad 5. La evidencia está en `analisis/consola/entorno.txt`.

**Cómo calculamos.** Los valores por tramo salen de los archivos `-raw.json` (muestras individuales de k6, con `--out json`), procesados con `analisis/por_tramo.py` y `analisis/valores_informe.py`. Contamos en segundos enteros desde la primera muestra de cada archivo. Esos `-raw.json` pesan entre 20 y 167 MB, así que no están en el repositorio; se regeneran corriendo `analisis/correr_todo.sh`. Los resúmenes `.txt`, `.json` y los `.html` sí están en `resultados/`.

## Actividad 1. Lectura del código de prueba

**1. ¿Por qué los usuarios se cargan con `SharedArray` y no con un `JSON.parse` directo en cada VU?**
Porque cada VU tiene su propio entorno de JavaScript. Con `JSON.parse` directo, cada uno guardaría su propia copia de los datos y, a más VUs, más memoria. Con `SharedArray` el archivo se carga una sola vez y todos lo leen sin modificarlo. Así k6 no gasta recursos de más ni mete ruido en el resultado.

**2. La variable `token` se declara fuera de `viajero`. ¿Qué efecto tiene en el número de logins? ¿Es realista?**
Al estar por fuera, el valor se conserva entre iteraciones y cada VU tiene el suyo. Por el `if (!token) iniciarSesion()`, cada VU inicia sesión una sola vez, salvo que reciba un 401 en `POST /incidentes`. Los logins dependen del número de VUs y no del de iteraciones: en la prueba de carga hubo 20 logins para 1267 flujos.

Nos parece realista para usuarios que mantienen su sesión: uno entra una vez y sigue navegando. Tiene dos límites. Todo el costo del login se concentra mientras suben los usuarios, y un VU que se reactiva conserva su token, cuando un usuario nuevo tendría que iniciar sesión. Además el servidor no aplica `expiraEnSeg`, así que el token no vence durante la prueba.

**3. Diferencia entre `check()` y `thresholds`. ¿Qué pasaría si un check falla en el 5 % de los casos?**
`check()` revisa una respuesta y anota si estuvo bien o mal, pero no detiene la prueba ni decide si pasa. El `threshold` es el criterio de aceptación sobre una métrica, y ese sí decide. Si un check falla en el 5 % de los casos, la tasa queda en 95 %. La prueba sigue hasta el final, porque ese umbral no tiene `abortOnFail`, pero incumple `checks{scenario:viajeros}: rate>0.99` y k6 termina con código 99. Sin ese umbral, las fallas solo quedarían contadas.

**4. ¿Para qué sirve la etiqueta `endpoint`?**
Para separar las métricas por funcionalidad. Con ella se puede poner un SLO a cada endpoint, como `http_req_duration{endpoint:eta}`, y sacar la tabla por endpoint de `resumen.js`. Sin la etiqueta, un endpoint lento quedaría escondido: en la prueba de carga, ETA incumple con 1574 ms mientras el p95 global es de solo 366 ms.

**5. ¿Qué representa `sleep()`? ¿Qué ocurriría con la carga si se elimina?**
Es el tiempo que una persona se demora leyendo y decidiendo: 3 s en promedio por flujo (0,75 + 0,75 + 1,5). Los escenarios `ramping-vus` y `constant-vus` son de modelo cerrado: cada VU empieza un flujo cuando termina el anterior. Sin pausas, el flujo pasaría de unos 3,5 s a unos 0,5 s y se pedirían unas 7 veces más flujos, aunque el pool limitaría el aumento real a unas 6 veces. Entonces 20 VUs ya no representarían a 20 personas.

**6. El escenario monitor consulta `/metricas`. ¿Por qué los SLO se filtran con `{scenario:viajeros}`?**
Porque `/metricas` es un endpoint interno y muy rápido que ningún viajero usa. Si entrara en el cálculo, sus tiempos bajos harían ver mejores los percentiles y la tasa de error de lo que realmente son. Con el filtro, los SLO miden solo el tráfico de los usuarios, y quedan por fuera las peticiones de `setup` y `teardown`.

## Actividad 2. Prueba de carga

Evidencia: `resultados/carga-2026-11-04T04-03-59.txt`, `.json`, `carga.html` y `carga-raw.json`. Usamos la configuración por defecto, con 20 VUs, durante 274 s y sin reinicios de la API.

| Endpoint | p50 (ms) | p95 (ms) | p99 (ms) | SLO p95 | ¿Cumple? |
|---|---|---|---|---|---|
| login | 24 | 29 | 30 | 1000 | Sí |
| buscar_rutas | 1 | 1 | 20 | 300 | Sí |
| detalle_ruta | 1 | 1 | 24 | 200 | Sí |
| incidentes_ruta | 122 | 157 | 161 | 500 | Sí |
| eta | 270 | 1574 | 1945 | 1000 | **No** |
| reportar_incidente | 154 | 196 | 202 | 800 | Sí |
| estadisticas | 85 | 109 | 129 | 1500 | Sí |
| TODOS (viajeros) | 89 | 366 | 1624 | 800 | Sí en p95; **no en p99** (límite 1500) |

| Indicador | Valor |
|---|---|
| Rendimiento | 20,0 req/s |
| Tasa de error HTTP | 0,53 % (29 de 5429, todos 502 de ETA) |
| Checks exitosos | 99,64 % |
| Memoria RSS inicial y final | 64 MB y 94 MB |

**1. ¿La API cumple los SLO con la carga esperada?**
No del todo. Cumple 9 de 11 umbrales, pero incumple el p95 de ETA (1574 frente a 1000 ms) y el p99 global (1624 frente a 1500 ms). Los dos tienen la misma causa: las 122 peticiones de 1000 ms o más fueron todas de ETA, y si quitamos ETA el p99 global baja de 1624 a 189 ms. Lo demás está holgado: error de 0,53 % frente a 1 %, checks de 99,64 % frente a 99 %, cola máxima del pool de 3 y ningún timeout.

**2. ¿Cuál es el endpoint con mayor p95? ¿Por qué es engañoso el promedio?**
ETA, con 1574 ms. Si miráramos solo su promedio, 383 ms, parecería sano porque queda muy por debajo del SLO. Pero hay dos grupos de respuestas: la mayoría tarda entre 100 y 400 ms y el 9,6 % tarda 1000 ms o más. El promedio se va hacia el primer grupo y esconde a los usuarios del segundo. Por eso el p95 es 4,1 veces el promedio.

**3. Causa del incumplimiento, control del equipo y dos estrategias de mitigación.**
La causa es la dependencia externa de tráfico (`server.js:175-178`), no la carga. ETA no usa el pool: solo espera al proveedor. Además su p95 no sigue a los usuarios: da 1673 ms en la subida, 1543 ms en el tramo sostenido y 1734 ms en la bajada.

El equipo de RutaSegura no controla cuánto se demora el proveedor, pero sí cómo se conecta con él, y hoy no hay tiempo máximo, caché ni respuesta alternativa. Proponemos dos estrategias:

- **Tiempo máximo con degradación controlada:** cortar la llamada a unos 800 ms y responder con un estimado calculado con `distanciaKm` y una velocidad promedio, marcado como `fuente: "estimado"`. Se limita la demora y se evitan los 502, a cambio de un dato menos preciso en esos casos.
- **Caché por ruta con vigencia corta:** guardar el ETA de cada ruta entre 1 y 5 minutos. Como solo hay 200 rutas, muchas consultas no tendrían que ir al proveedor, aunque el dato de tráfico sería un poco menos reciente.

**4. Ley de Little.** Peticiones en curso = 20,0 req/s (resumen de k6) × 0,127 s (promedio de viajeros) ≈ **2,5 peticiones en curso**. Con esto vimos que 20 usuarios no son 20 peticiones simultáneas: solo 2 o 3 tienen una petición dentro del servidor y los demás están en `sleep()`.

**Limitación.** Login tiene solo 20 muestras y estadísticas 52, así que sus percentiles altos son menos confiables.

## Actividad 3. Prueba de estrés

Evidencia: `resultados/estres-2026-11-04T04-19-16.txt`, `.json`, `estres.html`, `estres-raw.json` y `estres-metricas.txt`. Usamos la configuración por defecto, durante 604 s y sin reinicios.

El p95 y el % de error los calculamos sobre el minuto estable de cada escalón (60-120, 180-240, 300-360, 420-480 y 540-600 s). La cola, los timeouts y el lag los leímos de `/metricas` al final de cada escalón. El lag p99 y los timeouts son acumulados desde el inicio de la prueba.

| Escalón | VUs | p95 global (ms) | % error | Cola pool BD | Timeouts pool | Lag event loop p99 (ms) |
|---|---|---|---|---|---|---|
| 1 | 20 | 355 | 0,41 | 0 | 0 | 54,6 |
| 2 | 50 | 359 | 0,56 | 0 (máx. acumulado 3) | 0 | 23,2 |
| 3 | 100 | 359 | 0,57 | 0 (máx. acumulado 10) | 0 | 24,3 |
| 4 | 150 | 1185 | 0,42 | 29 (máx. acumulado 48) | 0 | 32,7 |
| Recuperación | 10 | 334 | 0,40 | 0 | 0 | 36,0 |

En toda la prueba hubo 72,7 req/s, error de 0,51 % y checks de 99,65 %. Incumple el p95 de ETA, `incidentes_ruta` y `reportar_incidente`, y el p95 y p99 globales.

{{grafica:estres}}

p95 por endpoint en cada escalón (ms):

| Endpoint | SLO | 20 VUs | 50 VUs | 100 VUs | 150 VUs | Recuperación |
|---|---|---|---|---|---|---|
| buscar_rutas | 300 | 3 | 1 | 1 | 20 | 1 |
| detalle_ruta | 200 | 1 | 2 | 1 | 22 | 1 |
| incidentes_ruta | 500 | 159 | 159 | 259 | **1222** | 157 |
| reportar_incidente | 800 | 196 | 198 | 299 | **1272** | 190 |
| eta | 1000 | **1511** | **1550** | **1464** | **1539** | 385 |
| estadisticas | 1500 | 131 | 104 | 51 | 62 | 67 |

**1. ¿En qué escalón se incumple el primer SLO? ¿Cuál fue?**
En el escalón 1, con 20 VUs: el p95 de ETA (1511 ms) y el p99 global (1564 ms). Pero esos no son por sobrecarga, ya aparecían en la Actividad 2. El primer incumplimiento causado por la carga está en el escalón 4, con 150 VUs: `incidentes_ruta` (1222 frente a 500 ms), `reportar_incidente` (1272 frente a 800 ms) y el p95 global (1185 frente a 800 ms). El p95 de ETA de 385 ms en recuperación no significa que haya mejorado: ese tramo tiene solo 179 muestras y el valor cambia entre ventanas.

**2. ¿Qué endpoints se degradan primero y cuáles se mantienen estables? ¿Qué tienen en común los que se degradan?**
Se degradan `incidentes_ruta` y `reportar_incidente`. Su p95 empieza a subir con 100 VUs y con 150 se multiplica por más de 6 frente al escalón 1. Lo que comparten es que son los únicos que pasan por el pool de conexiones (`pool.consultar`, `server.js:133` y `server.js:150`). `buscar_rutas`, `detalle_ruta` y `estadisticas` se mantienen dentro del SLO. ETA no cambia con la carga, aunque incumple, porque solo espera al proveedor. El login no lo evaluamos por escalón porque tiene una sola muestra por minuto estable.

**3. ¿Qué código de estado HTTP aparece al aumentar la carga? Relaciónelo con `poolBD`.**
El único error que vimos fue **502** (225 de 43 747), siempre en ETA, y su tasa no crece con la carga: se mueve entre 0,40 % y 0,57 %. Viene de la falla simulada del proveedor, no del pool.

**No apareció el 503**, que es lo que el pool devuelve cuando una petición espera más de `POOL_TIMEOUT_MS` (2000 ms): hubo 0 timeouts. Aun así, `poolBD` sí muestra la saturación: `enCola` llega a 29, con un máximo de 48, y `enUso` a 5 de 5. La espera promedio con 150 VUs fue de unos 886 ms (1006 ms de respuesta menos los 120 ms de la consulta), lejos de los 2000 ms que producen el 503. Esto pasa por el modelo cerrado: mientras un VU espera no manda más peticiones, así que la carga se frena sola. El sistema se puso más lento, pero no empezó a fallar.

| Escalón | Consultas al pool/s | Conexiones en uso (cálculo) | Ocupación |
|---|---|---|---|
| 20 VUs | 7,0 | 0,88 de 5 | 18 % |
| 50 VUs | 16,3 | 2,03 de 5 | 41 % |
| 100 VUs | 33,5 | 4,17 de 5 | 83 % |
| 150 VUs | 39,1 | 4,88 de 5 | 98 % |

Para esta tabla multiplicamos las consultas/s por el tiempo medio de servicio de `pool.js` (120 ms en consulta y 150 ms en reporte). La Ley de Little también cuadra con la cola: 39,1 consultas/s × 0,886 s ≈ 35 en espera, cerca de la media de 34 que registró el monitor en ese minuto (entre 23 y 42).

**4. ¿El sistema se recupera en el escalón final? ¿Cuánto tarda?**
Sí. En el minuto de recuperación el p95 global es de 334 ms frente a 355 ms del escalón 1, `incidentes_ruta` está en 157 ms frente a 159 ms, y la cola vuelve a 0. Mirando ventanas de 10 s desde que empieza el descenso (segundo 480), el p95 global vuelve al nivel del escalón 1 en unos **30 s** (350 ms en la ventana 510-520 s) e `incidentes_ruta` en unos **50 s** (157 ms en la ventana 530-540 s), mientras los usuarios siguen bajando. La memoria no se recupera: RSS se queda en 134 MB y la caché en 1244 entradas. Eso nos dio la pista para la Actividad 5.

## Actividad 4. Prueba de picos

Humo previo: `resultados/humo-2026-11-04T04-25-00.txt`, después de 7 intentos fallidos que también guardamos. Evidencia: `resultados/picos-2026-11-04T04-29-43.txt`, `.json`, `picos.html`, `picos-raw.json` y `picos-metricas.txt`. Configuración por defecto, 270 s y sin reinicios. En toda la prueba hubo 43,4 req/s, error de 0,50 % (todos 502 de ETA), checks de 99,66 % y 0 timeouts.

{{grafica:picos}}

**1. Compare el p95 del pico con el del escalón de 150 VUs de estrés. ¿Cuál es mayor y por qué?**

| Indicador | Estrés, 150 VUs (420-480 s) | Pico, 150 VUs (70-130 s) |
|---|---|---|
| p95 global | 1185 ms | 1147 ms |
| p99 global | 1612 ms | 1540 ms |
| p95 `incidentes_ruta` | 1222 ms | 1205 ms |
| Rendimiento | 138,8 req/s | 139,9 req/s |
| Cola máxima del pool | 48 | 49 |

Es mayor el de **estrés, por 38 ms (3 %)**. Creemos que es variación normal entre corridas, y con una sola corrida de cada una no podemos decir que una sea peor. Casi coinciden porque, con los mismos usuarios, las dos pruebas llegan al mismo equilibrio, limitado por el pool, y por eso también coincide el rendimiento. Donde sí se nota el pico es en el arranque: en los primeros 5 s (70-75 s) el p99 llega a 1731 ms, más que los 1612 ms de estrés, porque la cola pasa de 0 a 34 en unos 6 s (segundos 65 a 71).

**2. Observe `eventLoopLagMs`. ¿Qué indica y cómo afecta a endpoints sin relación con el login?**

| Segundo | Momento | Lag p99 acumulado (ms) | Lag máx. (ms) |
|---|---|---|---|
| 55 | Línea base | 1,1 | 75,9 |
| 62 | Subida | 19,2 | 75,9 |
| 65 | Subida | 22,4 | 105,3 |
| 68 | Subida | 24,3 | 105,3 |
| 71 | Fin de la subida | 25,5 | 105,3 |
| 80 | Pico | 52,2 | 105,3 |

Ese valor indica cuánto se atrasa un temporizador que se programa cada 50 ms (`server.js:31-38`). Si se atrasa es porque el único hilo de Node.js estaba ocupado y no podía atender nada más. Durante la subida, la causa principal es `crypto.pbkdf2Sync` (`server.js:78`), que calcula el hash de forma síncrona. Los 145 logins ocurren entre los segundos 60 y 71, con unos 22 ms cada uno: unos 3,2 s de la subida con el hilo bloqueado. El lag sigue subiendo después de los logins (52,2 ms en el segundo 80). Lo más probable es que esa segunda subida venga de las estadísticas, que también son síncronas: hubo una docena entre los segundos 70 y 80, de 80 a 130 ms cada una, más que cualquier login. Por eso no le atribuimos al login el lag máximo.

Esto afecta a endpoints que no tienen que ver con el login porque todos comparten ese hilo. `detalle_ruta` y `buscar_rutas` solo leen datos en memoria, y aun así:

| p95 (ms) | Línea base (5 VUs) | Subida (60-70 s) | Pico estable (70-130 s, 150 VUs) |
|---|---|---|---|
| `detalle_ruta` | 1 | **50** | 14 |
| `buscar_rutas` | 1 | **21** | 12 |

Son más lentos durante la subida que en el pico estable, aunque en la subida hay menos usuarios. Eso apunta al login y no a la cantidad de usuarios. Aclaramos que esta CPU calcula el hash rápido, así que el efecto fue moderado y el login nunca superó 136 ms. El bloqueo se ve mejor en la Actividad 5: 30 logins al mismo tiempo dan un p95 de 688 ms, cerca de 30 × 22 ms, porque se atienden uno tras otro.

**3. Estime el tiempo de recuperación después del pico.**
Unos **10 s** desde que empieza la caída (segundo 130). En la ventana 130-135 s el p95 es de 1091 ms; en 135-140 s baja a 383 ms, con la cola ya en 0; e `incidentes_ruta` vuelve a 158 ms en 140-145 s, frente a 157 ms en la línea base. La ventana 140-145 s muestra un p95 global de 1455 ms, pero son solo 44 peticiones y las domina ETA, así que no la tomamos como una recaída. En el tramo final (150-270 s) el p95 global es de 344 ms y los únicos errores son los 502 de ETA. La memoria no se recupera: RSS se queda en 113 MB frente a 69 MB antes del pico.

## Actividad 5. Prueba de resistencia

Evidencia con fuga: `resultados/resistencia-2026-11-04T04-42-55.txt`, `.json`, `resistencia.html`, `resistencia-raw.json` y `resistencia-metricas.txt`. Con `FUGA_MEMORIA=false`: `resultados/resistencia-2026-11-04T04-53-55.txt`, `.json`, `resistencia-corregida.html`, `resistencia-corregida-raw.json` y `resistencia-corregida-metricas.txt`. El heap, las entradas y RSS salen del monitor, y el p95 es el de los 2 minutos anteriores.

| Con fuga, minuto | 0 | 2 | 4 | 6 | 8 | 10 |
|---|---|---|---|---|---|---|
| Heap usado (MB) | 6 | 56 | 105 | 152 | 197 | 243 |
| Entradas en caché | 0 | 1017 | 1994 | 2948 | 3870 | 4789 |
| p95 global (ms) | - | 375 | 359 | 359 | 366 | 356 |
| Memoria RSS (MB) | 64 | 118 | 167 | 215 | 263 | 309 |

| Con `FUGA_MEMORIA=false`, minuto | 0 | 2 | 4 | 6 | 8 | 10 |
|---|---|---|---|---|---|---|
| Heap usado (MB) | 6 | 18 | 24 | 18 | 22 | 18 |
| Entradas en caché | 0 | 200 | 200 | 200 | 200 | 200 |
| p95 global (ms) | - | 356 | 360 | 359 | 356 | 359 |
| Memoria RSS (MB) | 64 | 85 | 87 | 84 | 86 | 87 |

{{grafica:heap}}

**1. Tendencia, proyección a 512 MB y por qué el heap es mejor indicador que RSS.**
El heap crece de forma lineal y constante: **23,54 MB/min** con R² = 0,9997 (121 muestras), que es justo lo que se espera de una fuga. Cada entrada suma unos 50 KB: (243 − 6) MB entre 4789 entradas.

| Límite | Se alcanzaría aproximadamente en |
|---|---|
| Heap de 512 MB, el límite del contenedor que pide el taller | Minuto 21 |
| RSS de 512 MB, lo que realmente mide el contenedor (24,29 MB/min) | Minuto 18 |
| Heap de 259 MB, el `heap_size_limit` medido dentro del contenedor | **Minuto 10,6** |

Lo más probable es que la API se caiga por falta de heap cerca del minuto 11, antes de llegar a 512 MB. Es una proyección: la prueba termina en el minuto 10, con 243 MB, y no alcanzamos a ver la caída. La velocidad también depende de cuántas búsquedas distintas se hagan.

El heap es mejor indicador porque mide los objetos de JavaScript que mantiene la aplicación, y ahí está la fuga. RSS es toda la memoria del proceso: incluye el runtime y no baja de inmediato cuando el recolector libera objetos. En la corrida corregida el heap se mueve entre 16 y 24 MB mientras RSS queda entre 75 y 88 MB, un nivel más alto que no significa que haya fuga.

**2. Causa en `GET /rutas` (`api/src/server.js:92-122`).**
Cada combinación distinta de origen, destino y página crea una entrada en `cacheBusqueda`, que es un `Map` global. Cada entrada guarda además un arreglo `historial` de 6400 posiciones (unos 50 KB) que nunca se usa (líneas 114-115). Con `FUGA_MEMORIA=true`, la condición de la línea 117 impide borrar entradas, así que el `Map` crece sin límite y el recolector no libera nada, porque todo sigue referenciado. En este script hay 20 orígenes, 21 opciones de destino y 500 páginas: 210 000 claves posibles, unos 10 GB. Como la clave sale de los parámetros que manda el usuario, cualquier cliente podría agotar la memoria.

**3. Comparación con `FUGA_MEMORIA=false`. ¿Afecta el tiempo de respuesta de la búsqueda?**

| Indicador | Con fuga | Corregida |
|---|---|---|
| Heap final | 243 MB | 18 MB |
| Tendencia del heap | 23,54 MB/min | 0,30 MB/min, R² = 0,08: sin tendencia |
| RSS final | 309 MB | 87 MB |
| Entradas en caché | 4789 | 200 (el límite) |
| Umbral `servidor_heap_mb < 150` | Incumple | Cumple |
| `buscar_rutas` p50 / p95 / p99 | 1 / 1 / 29 ms | 1 / 1 / 23 ms |
| p95 global / rendimiento | 363 ms / 36,1 req/s | 359 ms / 36,1 req/s |

La corrección **no afecta de forma apreciable el tiempo de respuesta de la búsqueda**, porque calcular una búsqueda cuesta muy poco: solo filtra 200 rutas en memoria. Lo que más nos llamó la atención es que la latencia tampoco delató la fuga: el p95 se mantuvo entre 356 y 375 ms mientras el heap se multiplicaba por 40. Por eso esta prueba necesita el umbral de heap. En las dos corridas también incumplen el p95 de ETA y el p99 global, por lo ya explicado.

**4. ¿Por qué este defecto no aparece en la prueba de carga de la Actividad 2?**

| Factor | Carga (Actividad 2) | Resistencia |
|---|---|---|
| Páginas de búsqueda | 3, con máximo de 1260 claves (unos 63 MB) | 500, con 210 000 claves (unos 10 GB) |
| Duración y usuarios | 4,5 min, 20 VUs | 10 min, 30 VUs |
| Heap final | 34 MB | 243 MB |
| Umbral de heap | No tiene | 150 MB |

La fuga existe en las dos pruebas, pero con 3 páginas tiene un techo. El estrés lo confirma: con 150 VUs la caché llega a 1244 entradas, cerca del máximo de 1260, y el heap no pasa de 75 MB. El defecto solo se nota con búsquedas variadas y suficiente tiempo.

## Actividad 6. Punto de quiebre

Evidencia: `resultados/punto-quiebre-2026-11-04T05-02-26.txt`, `.json`, `punto-quiebre.html` y `punto-quiebre-raw.json`. Configuración por defecto y sin reinicios.

| Indicador | Valor |
|---|---|
| Tiempo transcurrido al detenerse | 410 s (6 min 50 s) |
| Umbral que provocó la detención | `http_req_duration{scenario:viajeros}` p(95)<2000 (2001 ms). El de error no se incumplió: 1,19 % acumulado frente a 5 % |
| Tasa de llegada aproximada en ese momento | 41 flujos/s (1 + 59 × 410 / 600) |
| Rendimiento máximo observado | 170,5 req/s (ventana de 15 s desde el segundo 395) |

| Segundo | Tasa (flujos/s) | req/s | VUs | Sin iniciar | p95 global (ms) | p95 `incidentes_ruta` (ms) | % error | 503 |
|---|---|---|---|---|---|---|---|---|
| 270 | 28,3 | 120,4 | 19 | 0 | 354 | 176 | 0,72 | 0 |
| 300 | 31,2 | 130,9 | 23 | 0 | 371 | 355 | 0,71 | 0 |
| 315 | 32,7 | 138,6 | 27 | 0 | 422 | 455 | 0,48 | 0 |
| 330 | 34,2 | 140,5 | 58 | 10 | 1023 | 1051 | 0,57 | 0 |
| 345 | 35,7 | 144,3 | 75 | 19 | 1497 | 1543 | 0,46 | 0 |
| 360 | 37,1 | 147,8 | 105 | 29 | 2093 | 2122 | 1,44 | 23 |
| 375 | 38,6 | 161,4 | 116 | 10 | 2128 | 2144 | 4,30 | 90 |
| 390 | 40,1 | 168,0 | 119 | 2 | 2123 | 2142 | 4,37 | 101 |

{{grafica:quiebre}}

**Cómo leemos estos datos.** El sistema estuvo estable hasta unos 32 flujos/s. Desde el segundo 330, a unos 34 flujos/s, `incidentes_ruta` y el p95 global superan sus límites. Ahí también aparecen iteraciones sin iniciar, justo al superar los 50 VUs preasignados. Probablemente k6 se demora creando VUs, porque `maxVUs` es 1000, así que desde ese punto las tasas de la tabla son nominales. Desde el segundo 368 aparecen los **503** del pool (257 en total), que no habían salido en estrés. El lag se mantiene bajo (p99 de 35 ms), así que el cuello de botella es el pool y no la CPU. La cola llegó a 101 (`maxColaObservada`, `analisis/consola/punto-quiebre.log`). El umbral que detuvo la prueba usa el p95 acumulado, por eso reacciona tarde: el de las ventanas ya superaba 2000 ms unos 50 s antes. Tampoco tomamos el rendimiento máximo como capacidad útil, porque coincide con un error de entre 4 y 5 %.

**1. Modelo cerrado frente a abierto. ¿Por qué el abierto es más adecuado para la capacidad máxima?**
En el **modelo cerrado** (`ramping-vus`) hay un número fijo de usuarios y cada uno empieza su flujo cuando termina el anterior. Si el servidor se pone lento, mandan menos peticiones y la carga se frena sola. En el **modelo abierto** (`ramping-arrival-rate`) los flujos llegan a una tasa fija, sin importar cómo esté el servidor: el trabajo se acumula y k6 agrega VUs.

El abierto sirve mejor porque la carga no retrocede cuando el sistema se satura, y así se ve el quiebre real. Lo comprobamos: con 150 VUs en modelo cerrado la cola llegó a 48 con 0 timeouts, y en modelo abierto llegó a 101, con 503. También se parece más al tráfico real, porque los usuarios nuevos siguen llegando aunque el sistema esté lento.

**2. ¿Cuántos usuarios concurrentes podría atender sin incumplir los SLO?**
**Unos 100 usuarios como capacidad de operación, que sí verificamos, y cerca de 112 como máximo estimado.** Eso sí, ETA y el p99 global ya incumplen con cualquier carga por el proveedor externo, así que aquí evaluamos la degradación que causa la carga.

Para pasar de flujos/s a usuarios usamos la Ley de Little. Esta prueba no tiene pausas, pero un usuario real se demora unos 3,5 s por iteración: en estrés con 20 VUs, 20 / (24,3 req/s / 4,29 peticiones por flujo) ≈ 3,5 s. La tasa sostenible es de unos **32 flujos/s**, y 32 × 3,5 s ≈ **112 usuarios**. Es una estimación, porque esa tasa sale de una rampa y no de una carga estable. El estrés nos da un rango: con 100 VUs cumple los SLO sensibles a la carga y con 150 los incumple. Para confirmarlo haría falta una corrida a 112 VUs, que el taller no pide. Con 100 usuarios el pool ya está al 83 %, por eso recomendamos operar ahí. **El sistema no alcanza los 150 usuarios esperados en un cierre vial.** Si muchos usuarios llegan a la vez, como en la Actividad 4, el margen es menor.

## Actividad 7. Diagnóstico y verificación de mejoras

| # | Síntoma | Evidencia | Causa raíz probable | Mejora propuesta |
|---|---|---|---|---|
| 1 | Heap crece 23,54 MB/min; llegaría a su límite de 259 MB cerca del minuto 11 | `resistencia-*.txt`, `resistencia-metricas.txt` | Memoria: `cacheBusqueda` sin límite, con 50 KB de `historial` por entrada (`server.js:92-122`) | Caché LRU con límite y vigencia; eliminar `historial`; validar parámetros |
| 2 | Con 150 VUs, `incidentes_ruta` y `reportar_incidente` superan 1200 ms; cola de 48; 503 en punto de quiebre | `estres-*.txt`, `estres-metricas.txt`, `punto-quiebre-*.txt` | Pool: solo 5 conexiones (`config.js`, `pool.js`), con ocupación de 98 % | Dimensionar el pool y optimizar consultas con un índice por `rutaId` |
| 3 | `detalle_ruta` sube de 1 a 50 ms en la subida; lag p99 de 1,1 a 25,5 ms; login con p95 de 688 ms con 30 usuarios | `picos-*.txt`, `picos-metricas.txt`, `resistencia-*.txt` | CPU: `pbkdf2Sync` bloquea el hilo principal (`server.js:78`) | Usar `crypto.pbkdf2` asíncrono y limitar intentos de login |
| 4 | ETA con p95 de 1574 ms a cualquier carga y 502 en cerca del 2 % de sus llamadas | `carga-*.txt` | Dependencia externa sin tiempo máximo ni respuesta alternativa (`server.js:175-180`) | Tiempo máximo con estimado degradado y caché por ruta |
| 5 | Con 7,5 consultas/s de estadísticas, `buscar_rutas` sube de 2 a 31 ms | `reto-*.txt` | CPU: agregación O(rutas × incidentes) en el hilo principal (`server.js:186-212`) | Caché de 5 s y agregados precalculados |

Corrida optimizada: `resultados/estres-2026-11-04T12-57-25.txt`, `.json`, `estres-optimizada.html`, `estres-optimizada-raw.json` y `estres-optimizada-metricas.txt`. Configuración: `POOL_SIZE=20`, `FUGA_MEMORIA=false`, `CACHE_ESTADISTICAS=true`. Un primer intento se cortó hacia el segundo 442 porque se cerró la sesión de Windows; lo descartamos y lo repetimos completo.

| Indicador (escalón de 150 VUs) | Antes | Después | Variación (%) |
|---|---|---|---|
| p95 global (ms) | 1185 | 364 | −69,3 |
| p95 incidentes_ruta (ms) | 1222 | 158 | −87,1 |
| p95 estadisticas (ms) | 62 | 143 | +130,6 |
| Tasa de error | 0,42 % | 0,53 % | +0,11 puntos, sin significado: son los 502 de ETA |
| Rendimiento (req/s) | 138,8 | 180,3 | +29,9 |
| Memoria RSS final (MB) | 134 | 78 | −41,8 |

Los valores son del minuto estable, menos RSS, que es la última lectura del monitor. Con 150 VUs, RSS fue de 138 MB antes y 92 MB después (`-metricas.txt`, segundo 480). Con la API optimizada la cola fue 0 en toda la prueba, y el p95 con 150 VUs (364 ms) es casi igual al de 20 VUs (361 ms). ETA y el p99 global siguen incumpliendo.

**1. ¿Qué mejora tuvo mayor impacto? ¿Alguna no tuvo efecto medible?**
**`POOL_SIZE=20` fue la de mayor impacto**: eliminó la cola (de 48 a 0), bajó `incidentes_ruta` un 87,1 % y subió el rendimiento un 29,9 %. El rendimiento sube porque, en modelo cerrado, cuando los usuarios dejan de esperar mandan más peticiones.

`FUGA_MEMORIA=false` **no tuvo efecto medible en los tiempos**, aunque sí en memoria: RSS final de 134 a 78 MB y heap de 67 a 20 MB. Con 3 páginas la fuga tiene un techo y aquí no alcanza a hacer daño.

`CACHE_ESTADISTICAS=true` **empeoró el p95 de su propio endpoint** (de 62 a 143 ms), que a primera vista no tiene lógica, pero mejoró lo que más importa: el promedio bajó de 50 a 12 ms y la mediana de 49 a 1 ms. Con unas 2 consultas/s y una vigencia de 5 s, cerca de 1 de cada 10 recalcula el reporte, así que el p95 ahora solo mide los recálculos. Con estos datos no pudimos explicar por qué cada recálculo cuesta más que antes. Dos causas posibles son los incidentes acumulados y que V8 optimice tarde una función que se ejecuta poco: en picos su duración cae de unos 90 a unos 30 ms tras unas 30 ejecuciones, aunque en el reto con caché también baja. Es una hipótesis que no medimos; se podría comprobar con `node --trace-opt`. Cambiamos las tres variables a la vez porque así lo indica la actividad, aunque el README recomienda cambiar una sola; por eso repartimos el efecto según el endpoint que afecta cada una.

**2. Riesgos de aumentar `POOL_SIZE` en un entorno real.**
Aquí la base de datos es simulada y no sufre con más conexiones, así que la mejora que medimos es un **techo optimista**. En una base real:

- Cada conexión consume memoria y procesos en el servidor de base de datos.
- Con más consultas al mismo tiempo aumentan el cambio de contexto y la contención por bloqueos, y todas pueden volverse más lentas.
- Se puede agotar `max_connections`, y el tamaño se multiplica por las instancias de la API (4 × 20 = 80 conexiones).
- El cuello de botella no desaparece, solo se pasa a la base de datos.

Lo correcto sería probar el nuevo tamaño contra la base real, vigilar su CPU y sus bloqueos, usar un pooler como PgBouncer y optimizar primero las consultas.

**3. Corrección de `pbkdf2Sync` y por qué reduciría el retraso del event loop.**

```
const { promisify } = require('util');
const pbkdf2 = promisify(crypto.pbkdf2);

app.post('/auth/login', async (req, res) => {
  // ... mismas validaciones ...
  const derivada = await pbkdf2(String(clave), registro.sal, config.loginIteraciones, 32, 'sha256');
  if (derivada.toString('hex') !== registro.hash) return res.status(401).json({ error: 'Credenciales inválidas' });
  // ... crear token y responder ...
});
```

`crypto.pbkdf2` calcula el hash en el grupo de hilos de libuv (4 por defecto) y no en el hilo principal, que puede seguir atendiendo otras peticiones. El costo de CPU no desaparece: `cpus: 1.0` es una cuota, y varios hilos de libuv pueden agotarla y pausar por momentos al hilo principal. Aun así, ningún hash deja ocupado el event loop durante todo su cálculo. No la aplicamos al código porque el taller pide proponerla; su efecto todavía hay que medirlo.

## Actividad 8. Reto: diseño de una prueba propia

Script: `k6/06-reto-estudiante.js`, con el escenario `pantallas` (`constant-arrival-rate`, 15 consultas cada 2 s = 7,5/s, 3 min, de 20 a 50 VUs), umbrales exclusivos y `pantallaControl`, con su etiqueta y validaciones. Lo corrimos dos veces, con la API recién creada. Evidencia: sin caché, `resultados/reto-2026-11-04T13-03-04.txt`; con caché, `resultados/reto-2026-11-04T13-07-12.txt`; más `.json`, `reto-*-cache.html`, `-raw.json` y `-metricas.txt`.

| Indicador | `CACHE_ESTADISTICAS=false` | `CACHE_ESTADISTICAS=true` |
|---|---|---|
| Pantallas (`{scenario:pantallas}`): consultas, error | 1351, 0 % | 1351, 0 % |
| Pantallas: p50 / p95 / máx. (ms) | 34 / 46 / 1347 | 1 / 2 / 837 |
| Umbrales de pantallas (p95 < 1500 ms y error < 1 %) | Cumple | Cumple |
| Viajeros: p95 / p99 global (ms) | 377 / 1496 | 362 / 1526 |
| Viajeros: `buscar_rutas` p90 / p95 (ms) | 22 / 31 | 1 / 2 |
| Viajeros: `detalle_ruta` p90 / p95 (ms) | 31 / 34 | 1 / 2 |
| Viajeros: `incidentes_ruta` p95 (ms) | 161 | 159 |
| Viajeros: `reportar_incidente` p95 (ms) | 210 | 199 |
| Lag del event loop p50 / p99 (ms, segundo 175) | 0,6 / 45,4 | 0,3 / 23,6 |
| Tasa de error (viajeros) | 0,71 % | 0,38 % |

Sin caché incumple solo ETA, y con caché, ETA y el p99 global. Ese p99 está en el borde (1496 y 1526 ms frente a 1500) y depende de los ETA lentos, no de la caché. La diferencia de error también viene de ETA (31 y 17 respuestas 502). No hubo iteraciones sin iniciar.

**¿Las consultas de las pantallas afectan el tiempo de respuesta de los viajeros, aunque usen endpoints distintos? Explique el mecanismo.**
**Sí.** Sin caché, el p95 de `buscar_rutas` pasa de 2 a 31 ms y el de `detalle_ruta` de 2 a 34 ms, aunque nada tienen que ver con las estadísticas. El SLO se sigue cumpliendo, pero se pierde margen.

**El motivo es cómo ejecuta Node.js.** Toda la lógica de JavaScript corre en un solo hilo, que atiende una tarea a la vez desde el event loop. La agregación de estadísticas es síncrona: mientras recorre los incidentes (`server.js:186-212`), no se puede atender ninguna otra petición. Con 7,5 consultas/s de unos 35 ms en promedio, sin contar las 60 primeras del arranque, el hilo está ocupado cerca del **27 % del tiempo** (7,5 × 0,035). Es un valor aproximado, porque esa duración incluye algo de espera. Por eso parte de las peticiones llega con el hilo ocupado y le toca esperar. El p95 de `buscar_rutas` (31 ms) es muy parecido a lo que dura normalmente una consulta de estadísticas (p50 de 34 ms), y para nosotros esa es la huella de la espera.

**Con caché**, el resultado se calcula una vez cada 5 s y las demás consultas responden en 1 a 2 ms sin recorrer los incidentes. El hilo queda libre y esos endpoints vuelven a 2 ms. Lo que entendimos: dentro del servidor no hay escenarios separados, lo que comparten es el hilo. Además, sin caché el costo crece a medida que se acumulan incidentes.

## Recomendaciones al equipo de desarrollo, por impacto para el negocio

Hoy RutaSegura funciona bien en un día normal, pero fallaría justo cuando más se necesita: un cierre vial anunciado trae más usuarios de los que soporta. Además hay un riesgo que no se ve en los tiempos de respuesta: la aplicación puede quedarse sin memoria y caerse del todo. Por eso ordenamos las acciones según cuánto daño evitan: primero lo que puede dejar el servicio fuera de línea, luego lo que limita cuántos usuarios aguanta y al final lo que hace más lenta la experiencia.

| Prioridad | Qué hacer | Por qué importa | Qué se espera conseguir |
|---|---|---|---|
| 1. Crítica | Poner un tope a la memoria que usa la búsqueda de rutas y validar lo que el usuario escribe | Con búsquedas variadas la aplicación se quedaría sin memoria hacia el minuto 11, aunque los tiempos se vean normales, y cualquier persona podría provocarlo a propósito | Memoria estable. En la prueba bajó de 243 MB a 18 MB sin hacer la aplicación más lenta |
| 2. Alta | Dar más capacidad para consultar la base de datos, después de probarlo con la base real, y revisar esas consultas | Es lo que limita cuántos usuarios aguanta: hoy no llega a los 150 de un cierre vial | Sin esperas con 150 usuarios. En la simulación, la consulta de incidentes pasó a tardar 87 % menos |
| 3. Alta | Hacer que el inicio de sesión no bloquee al resto de usuarios y limitar los intentos | Cuando muchas personas entran a la vez, cada inicio de sesión frena a todas las demás | Menos demoras en los picos. Falta comprobarlo: es una propuesta que no se aplicó |
| 4. Media | Poner un tiempo máximo de espera al proveedor del tiempo estimado de viaje, mostrar un valor aproximado cuando se demore y guardar el último dato de cada ruta unos minutos | Es lo único que incumple el objetivo con cualquier cantidad de usuarios: cerca de 1 de cada 10 consultas tarda más de 1 segundo. Va en cuarto lugar porque afecta una sola función y no tumba el servicio | Cumplir el objetivo sin depender de la velocidad del proveedor. Falta comprobarlo |
| 5. Media | Guardar el reporte de estadísticas unos segundos en lugar de recalcularlo en cada consulta | Con las pantallas del centro de control, ese cálculo ocupa cerca del 27 % del tiempo del servidor y hace más lentas todas las demás funciones | Comprobado: la búsqueda de rutas pasó de 31 a 2 ms con las 15 pantallas conectadas |
| 6. Continua | Crear alertas de memoria y de espera en la base de datos, y repetir estas pruebas con cada versión nueva | La fuga de memoria no se vio en los tiempos de respuesta: sin alertas, la falla llega sin aviso | Detectar los problemas antes de que los vean los usuarios |

## Conclusión sobre la capacidad de RutaSegura

**Con la configuración actual, RutaSegura no se satura con los 20 usuarios de un día normal, aunque ya incumple ETA y el p99 global por el proveedor externo, y no soporta los 150 de un cierre vial.** Puede operar con margen con unos 100 usuarios concurrentes, y estimamos cerca de 112 como máximo. Por encima de eso se satura el pool de 5 conexiones: primero se ponen lentos los tiempos y, si la carga sigue, aparecen errores 503. Al bajar la carga se recupera sola en menos de 1 minuto.

Hay tres defectos que esa cifra no muestra. La fuga de memoria puede tumbar la API con búsquedas variadas aunque los tiempos se vean bien. El login síncrono y las estadísticas sin caché frenan a todos porque comparten un solo hilo. Y ETA incumple su SLO con cualquier carga porque depende de un proveedor externo. Con las mejoras simuladas el sistema sostiene 150 VUs con un p95 de 364 ms y sin cola, aunque en producción habría que validarlo contra una base de datos real.

**Limitaciones.** La base de datos y el proveedor externo son simulados. k6 y la API corrieron en el mismo equipo, con la API limitada a 1 CPU y 512 MB y con otros contenedores detenidos. Cada escenario se corrió una sola vez, en dos tramos del mismo día por el corte que contamos en la Actividad 7. No medimos el punto de quiebre de la API optimizada. Además el equipo es rápido: en otro computador el login y las estadísticas podrían tardar más.
