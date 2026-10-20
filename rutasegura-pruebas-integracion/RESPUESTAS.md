# Respuestas del taller — RutaSegura (Integración)

Integrantes:
- Jeniffer Cano Sandoval
- Santiago Gómez Cano

## Ejercicio 1 — Orden de integración

Dibujen (o describan) el orden en que integrarían los módulos de RutaSegura con cada estrategia, indicando en cada paso qué stubs o drivers se necesitan.

| Paso | Top-down: módulos reales | Stubs necesarios | Bottom-up: módulos reales | Drivers necesarios |
|---|---|---|---|---|
| 1 | `MonitorRuta` con validaciones, geo, eta y alertas (nivel 1) | `ProveedorGPSStub`, `RepositorioRutasStub`, `ServicioTraficoStub`, `NotificadorStub` | geo + eta + alertas | `driverCalculoLlegada`, que hace de `MonitorRuta` |
| 2 | Lo anterior + `NotificadorAcudientes` (nivel 2) | `ProveedorGPSStub`, `RepositorioRutasStub`, `ServicioTraficoStub`, `MensajeriaStub` | eta + `NotificadorAcudientes` | `driverNotificacion`, con `MensajeriaStub` debajo porque el proveedor de SMS es externo |
| 3 | Lo anterior + servicio de tráfico, base de datos de rutas y GPS reales cuando estén disponibles | Solo `MensajeriaStub`, para no mandar SMS reales en pruebas | `MonitorRuta` real sobre todos los módulos anteriores | Ninguno, las pruebas de Jest hacen de llamador. Los externos siguen como stubs hasta que existan |

## Preguntas

**1.** Con sus palabras y usando un archivo de este repositorio como ejemplo: ¿cuál es la diferencia entre un stub y un driver? ¿En qué dirección de la llamada está cada uno?

El stub está debajo del módulo que probamos, es el que recibe la llamada. Por ejemplo, a `ProveedorGPSStub` lo llama `MonitorRuta` en lugar del GPS real del bus, y responde la posición que le configuramos o lanza el error de "sin señal". El driver está arriba, es el que hace la llamada. `driverCalculoLlegada` llama a geo, eta y alertas en el mismo orden en que lo haría `MonitorRuta`, que es el módulo que reemplaza mientras no existe.

El dibujo del Paso 1 nos quedó así:

```
   driverCalculoLlegada ──→ [ geo, eta, alertas ]                       (bottom-up)
   [ MonitorRuta ] ──→ ProveedorGPSStub, RepositorioRutasStub,
                       ServicioTraficoStub, NotificadorStub             (top-down)
```

El arreglo `llamadas` del stub sirve para revisar a quién consultó `MonitorRuta` y con qué datos, además del reporte que devolvió. Con una placa sin ruta comprobamos que `gps.llamadas` queda vacío, y con `'  wpx482 '` que el GPS se consultó con `'WPX482'`.

**2.** Todos los módulos de `src/` pasaron sus pruebas unitarias en el taller anterior. ¿Por qué aun así pueden aparecer defectos al integrarlos? Den un ejemplo que hayan encontrado.

Porque la prueba unitaria revisa que cada módulo cumpla su propio contrato, pero no que los dos lados de una interfaz estén de acuerdo. Nos pasó dos veces. En el DEF-INT-01 el GPS entrega m/s y `eta` espera km/h; cada uno está bien por su lado, pero `MonitorRuta` le pasa los 10 m/s a `eta` como si fueran 10 km/h y el ETA sale en 8 minutos en vez de 3. En el DEF-INT-02 `alertas` rechaza retrasos negativos, que es lo correcto, y `MonitorRuta` le manda −7 cuando el bus va adelantado, entonces todo termina en `RangeError`.

Algo que nos llamó la atención: `monitorRuta.ts` quedó con 100 % de cobertura de líneas y ramas y aun así tiene estos dos defectos. Que una línea se ejecute no quiere decir que haga lo correcto.

**3.** En `monitorRuta.nivel1.test.ts` el notificador es un stub y en `monitorRuta.nivel2.test.ts` es el real. ¿Qué defecto podría pasar desapercibido en el nivel 1 pero detectarse en el nivel 2?

El `NotificadorStub` acepta cualquier número de minutos y devuelve un valor fijo; no arma el mensaje ni aplica el umbral de 10 minutos. En el nivel 1 vemos que `MonitorRuta` le entregó 8 minutos, pero eso se queda en un número. En el nivel 2, con el notificador real, el mismo error ya aparece en el SMS: "llegará en aproximadamente 8 minutos" cuando el bus está a 3. Y con el umbral real, un ETA inflado puede hacer que no salga ningún SMS: un bus lejos a 10 m/s llega en 6 minutos, el sistema calcula 20 y no avisa.

También hay cosas que solo se pueden ver en el nivel 2, como un formato de mensaje mal armado, el filtro de `notificacionesActivas` o el manejo de errores del proveedor de SMS. El stub nunca lanza excepciones, así que si el notificador real las dejara pasar, el nivel 1 no lo mostraría. Lo revisamos con `monitorear_conFalloDeUnSMS_debeReportarSoloLosEnviosExitosos` y esa parte sí funciona bien.

**4.** Un stub siempre responde lo que ustedes le configuran. ¿Qué riesgo hay si el stub no se comporta como el componente real (por ejemplo, si `ProveedorGPSStub` devolviera km/h en lugar de m/s)? ¿Cómo lo mitigarían?

El riesgo es que el stub termine ocultando el defecto. Si devolviera km/h, el DEF-INT-01 no habría aparecido en ninguna prueba: el valor coincidiría con lo que espera `eta`, todo pasaría en verde y en producción el GPS real mandaría m/s y los ETA saldrían 3.6 veces más altos.

Para evitarlo, el stub se debe construir a partir del contrato y no de lo que el código consume; en este caso `src/servicios.ts` dice claramente que `velocidadMs` está en metros por segundo. También ayuda usar respuestas reales del fabricante del GPS como datos del stub, correr las mismas pruebas contra el componente real cuando esté disponible (pruebas de contrato) y seguir integrando por niveles, cambiando stubs por componentes reales y repitiendo las pruebas en cada paso.

**5.** Comparen `npm run driver` (driver de consola) con `tests/bottom-up/calculoLlegada.test.ts`. ¿Qué ventajas tiene el segundo? ¿Hay algún caso en que el driver de consola sea útil?

El driver de consola imprime una tabla y alguien tiene que mirar cada número y decidir si está bien. Por ejemplo, la fila "Lejos, vía libre" muestra 7 minutos y no hay nada que diga si eso es correcto. La prueba en Jest ya tiene el valor esperado calculado a mano, compara sola, dice exactamente qué falló y se puede correr en cada cambio, en integración continua y como regresión.

El driver de consola sí sirve para explorar: ver varios escenarios de una vez, revisar los cálculos antes de escribir las pruebas, mostrarle el comportamiento a alguien que no programa o depurar un caso puntual. Ayuda a entender el sistema, pero no reemplaza una prueba.

**6.** ¿Qué estrategia (top-down o bottom-up) les permitió encontrar primero cada defecto? ¿Por qué?

Los dos salieron en top-down nivel 1, y el DEF-INT-01 volvió a aparecer en el nivel 2, ya en el texto del SMS.

Con bottom-up no había forma de encontrarlos, porque los dos están en el código de `MonitorRuta` que une los módulos, y en bottom-up ese módulo lo reemplazan los drivers. `driverCalculoLlegada` recibe `velocidadKmh` directamente, sin pasar por el GPS, entonces no hay conversión que pueda fallar. Además el mismo driver aplica `Math.max(0, …)` al retraso, o sea que cumple la RN-20 y el módulo real no.

Igual el bottom-up nos sirvió: las 9 pruebas pasaron, entonces cuando fallaron las de top-down ya sabíamos que geo, eta, alertas y el notificador funcionan bien juntos y que el problema tenía que estar en `MonitorRuta`. Eso nos ahorró bastante tiempo para ubicar los defectos.

**7.** El servicio de tráfico "lo está construyendo otro equipo". ¿Cómo les permitió el stub avanzar sin esperarlo? ¿Qué pruebas tendrán que repetir cuando el servicio real esté listo?

`ServicioTraficoStub` implementa la interfaz `ServicioTrafico`, así que para `MonitorRuta` es igual que el real. Con él probamos factor 1.0 (vía libre), 1.5, 3.0 (trancón) y la caída del servicio (RN-17) sin depender del otro equipo ni del tráfico que haya en el momento.

Cuando el servicio real esté listo hay que repetir todas las pruebas que pasan por `EN_RUTA`, porque todas consultan el tráfico, sobre todo `monitorear_conServicioDeTraficoCaido_debeUsarFactorPorDefecto15` y `monitorear_conBusMuyRetrasado_debeReportarAlertaGrave`. También hay que agregar casos que el stub no cubre. El stub ignora las coordenadas que recibe, así que no hemos verificado que `MonitorRuta` le mande la posición correcta del bus. Tampoco probamos respuestas lentas ni un factor fuera de 1.0 a 3.0; en ese caso `eta` lanzaría `RangeError` y `MonitorRuta` no lo controla, porque la RN-17 solo cubre que el servicio falle.

**8.** ¿Por qué todas las pruebas usan `HORA_ACTUAL` fija en vez de `new Date()`? ¿Qué pasaría con la prueba de retraso a las 6:30 a. m. y a las 2:00 p. m.?

Para que las pruebas sean repetibles (la R de FIRST) y den el mismo resultado sin importar cuándo se corran. El retraso compara la hora estimada contra una hora programada fija (06:30 o 06:45 del 13 de octubre). Si usáramos `new Date()`, a las 6:30 a. m. de ese día las pruebas darían lo esperado, pero a las 2:00 p. m. la llegada estimada quedaría cerca de las 2:03 p. m. y el retraso en unos 450 minutos. La prueba del bus adelantado ya no tendría un bus adelantado, dejaría de detectar el DEF-INT-02 y fallaría por otra razón. Las horas exactas como 06:33 tampoco coincidirían nunca. Una prueba que pasa o falla según la hora no es confiable.

**9.** Si el proyecto hubiera usado integración **big bang**, ¿cómo habría sido el diagnóstico de los defectos que encontraron?

Mucho más demorado. Solo habríamos visto los síntomas: un SMS que dice 8 minutos cuando el bus está a 3, alertas LEVE que no deberían salir y un `RangeError` cuando el bus va temprano. Con todo integrado, el ETA mal calculado podía venir del GPS, de Haversine, del factor de tráfico, de `eta` o del notificador. Y como el `RangeError` sale de `alertas.ts`, lo primero que uno sospecharía es de `alertas`, que en realidad está bien.

Además un defecto tapa parcialmente al otro: el DEF-INT-01 infla el ETA, los buses parecen ir más tarde y hay menos casos de bus adelantado, así que el DEF-INT-02 se ve menos. Al integrar por pasos, cada prueba se enfocó en una regla y cada falla nos llevó a una línea concreta de `MonitorRuta`.

**10.** Para cada defecto encontrado, describan la cadena **error → defecto → falla**. ¿Es un defecto de una unidad o de la **interfaz** entre unidades? Justifiquen.

DEF-INT-01:
- Error: quien desarrolló `MonitorRuta` asumió que el GPS entregaba km/h, aunque `servicios.ts` dice que son m/s.
- Defecto: en `src/monitorRuta.ts:84` se asigna `posicion.velocidadMs` a `velocidadKmh` sin multiplicar por 3.6.
- Falla: el ETA sale en 8 minutos en vez de 3, los SMS llevan minutos que no son, a algunos acudientes no les llega el SMS aunque el bus esté cerca y coordinación recibe alertas de retraso que no existen.
- Es de interfaz. Ni el GPS ni `eta` tienen nada mal, lo que falla es la conversión de unidades entre los dos.

DEF-INT-02:
- Error: no se tuvo en cuenta el caso del bus adelantado ni que `determinarNivelAlerta` solo acepta retrasos mayores o iguales a 0.
- Defecto: en `src/monitorRuta.ts:104-107` el retraso se calcula sin `Math.max(0, …)`.
- Falla: cuando el bus va temprano, `monitorear` termina en `RangeError` y no hay reporte, ni alerta, ni SMS.
- Es de interfaz. `alertas` cumple su contrato al rechazar negativos; el que no lo respeta es `MonitorRuta` cuando la llama. La RN-20 es una regla de `MonitorRuta`, pero el problema se manifiesta al pasarle el valor a `alertas`.

---

## Anexo — Cálculos del Paso 2.1

Usamos la fórmula de la RN-01: `minutos = ⌈ distancia / velocidad × 60 × factor ⌉`. Las distancias con Haversine dan 1.322 km para el bus cerca y 3.314 km para el bus lejos.

| Escenario | Distancia | Velocidad | Factor | Minutos ETA | Hora llegada | Programada | Retraso | Alerta |
|---|---|---|---|---|---|---|---|---|
| Ejemplo | 1.322 km | 30 km/h | 1.0 | 3 | 06:33 | 06:40 | 0 | NINGUNA |
| Lejos y trancón | 3.314 km | 15 km/h | 3.0 | 40 (39.77) | 07:10 | 06:40 | 30 | GRAVE |
| Retraso de exactamente 15 | 1.322 km | 30 km/h | 1.0 | 3 | 06:33 | 06:18 | 15 | LEVE |
| Bus en el paradero | 0 km | 30 km/h | 1.0 | 0 | 06:30 | 06:40 | 0 | NINGUNA |
| Bus detenido | 1.322 km | 0 km/h | 1.0 | null | null | 06:40 | null | null |

Para el bus en el paradero le pusimos al bus las mismas coordenadas de `PARADERO_COLEGIO`.

En el Paso 2 no encontramos defectos con bottom-up, y tiene sentido: esos módulos ya venían corregidos en la v1.1 y la unión entre ellos funciona (las unidades que espera cada uno, el `null` cuando el bus está detenido y el umbral del notificador). Los defectos estaban en el módulo que los drivers reemplazan.

Sobre el reto de la prueba 8: con el tráfico caído y el bus cerca a 10 m/s, la especificación da 4 minutos, pero el código da 12 por el DEF-INT-01. Si comparábamos contra 4, la prueba iba a fallar por la conversión de unidades y no por la RN-17. Con el oráculo relativo, comparando el tráfico caído contra `ServicioTraficoStub(1.5)`, los dos monitores pasan por la misma conversión y lo único que cambia es de dónde sale el factor. Con la misma idea dejamos aisladas del DEF-INT-01 las pruebas de alerta GRAVE y de la llamada al notificador del nivel 1, para que cada prueba que falla apunte a un solo defecto.
