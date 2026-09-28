# Respuestas del taller — RutaSegura

Integrantes:
- Santiago Gómez Cano
- Jennifer Cano Sandoval

## Ejercicio 1 — Diseño de casos (RN-01 a RN-04)

| Regla | Entradas (velocidad, distancia, factor) | Resultado esperado (calculado a mano) | Tipo (feliz / límite / error) |
|---|---|---|---|
| RN-01 | 40, 10, 1.5 | (10/40)×60×1.5 = 22.5 → 23 | Feliz |
| RN-02 | 0, 15, 3.0 | null (velocidad 0 con distancia > 0) | Límite |
| RN-03 | 40, -5, 1.5 | RangeError | Error |
| RN-03 | -10, 5, 1.5 | RangeError | Error |
| RN-04 | 30, 10, 3.0 | (10/30)×60×3.0 = 60 | Límite (factor máximo permitido) |
| RN-04 | 30, 10, 3.1 | RangeError | Error |

## Preguntas

**1.** Para `calcularMinutosEstimados`, ¿qué valores de entrada escogieron para el caso feliz y por qué esos y no otros? ¿Qué demuestra esa prueba y qué NO demuestra?

Para el caso feliz escogimos 40 km/h de velocidad, 10 km de distancia y un factor de tráfico de 1,5. Usamos esos valores porque son los del ejemplo del README y nos permitían comprobar el cálculo con un escenario normal. Al hacer la operación a mano obtuvimos 22,5 minutos y, como se redondea hacia arriba, el resultado esperado era 23. La prueba `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula` comprueba el resultado esperado según la especificación y permitió detectar que la implementación actual no aplica correctamente la fórmula. Sin embargo, esta prueba no demuestra que la función se comporte bien en todos los casos, por ejemplo, cuando la velocidad es cero, la distancia es negativa o el factor está por fuera del rango permitido.

**2.** Tomen su prueba de caso feliz de RN-01 y cambien únicamente el dato `factorTrafico` a `1.0` (ajustando el valor esperado según la fórmula). ¿Cambia el resultado de la prueba (pasa / falla)? ¿Qué les enseña esto sobre la selección de datos de prueba?

Al cambiar el factor de tráfico a 1,0, el resultado esperado es 15 minutos, porque (10/40) × 60 × 1,0 = 15. Con ese valor la prueba pasa, incluso si el código divide por el factor en vez de multiplicarlo. Esto ocurre porque multiplicar o dividir entre 1 da el mismo resultado. Con esta prueba nos dimos cuenta de que no basta con escoger cualquier dato válido, ya que algunos valores pueden ocultar un error. Por eso fue mejor usar factores como 1,5 o 2,0, que sí permiten notar la diferencia entre las dos operaciones.

**3.** En RN-06 y RN-08, ¿por qué probaron exactamente los valores límite (90, -90, 5, 15, etc.) y no solo valores "del medio" como 45 o 10? Expliquen con el resultado que obtuvieron.

Probamos exactamente los límites porque en esos puntos es más fácil encontrar errores en los comparadores. En RN-06, las pruebas `validarCoordenadas_conLatitudEnLimiteSuperior_debeRetornarTrue` y `validarCoordenadas_conLatitudEnLimiteInferior_debeRetornarTrue` mostraron que 90 y -90 debían aceptarse, pero la función devolvió `false`. En RN-08 pasó algo parecido: `determinarNivelAlerta_conRetrasoDeQuinceMinutos_debeRetornarLeve` esperaba `'LEVE'` para 15 minutos, pero el resultado fue `'GRAVE'`. Si solo hubiéramos probado valores intermedios como 45 o 10, probablemente no habríamos encontrado esos errores.

**4.** Una prueba que pasa, ¿demuestra que la función es correcta? Argumenten usando un ejemplo real de su suite.

No necesariamente. Que una prueba pase significa que, para esos datos específicos, la función respondió como esperábamos, pero no garantiza que funcione bien en todos los escenarios. Un ejemplo fue RN-01: si solo hubiéramos usado un factor de 1,0, la prueba habría pasado aunque el código estuviera dividiendo en lugar de multiplicar. El problema se hizo visible cuando usamos 1,5 en `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula`. Por eso consideramos importante probar diferentes casos y no quedarnos con un único resultado correcto.

**5.** En `NotificadorAcudientes`, ¿por qué usaron un mock en lugar del proveedor real de SMS? ¿Qué verifica `toHaveBeenCalledWith` que no verifica el valor de retorno de la función?

Usamos un mock porque `NotificadorAcudientes` depende de un servicio externo de SMS y no tenía sentido enviar mensajes reales cada vez que ejecutábamos las pruebas. Además de generar costos, eso haría que la prueba dependiera de la conexión y de que el proveedor estuviera disponible. Con `jest.fn()` pudimos simular envíos exitosos, fallidos y errores de manera controlada. `toHaveBeenCalledWith` nos permitió revisar los datos exactos con los que se llamó al servicio, como el número y el contenido del mensaje. El valor de retorno, por sí solo, únicamente nos decía cuántos envíos habían sido exitosos.

**6.** ¿Qué porcentaje de cobertura obtuvieron? ¿Es posible tener 100 % de cobertura y aun así tener un defecto sin detectar? Muestren un ejemplo concreto con el código de RutaSegura.

Obtuvimos 100 % de cobertura en sentencias, ramas, funciones y líneas de los cuatro archivos de `src/` (se ve corriendo `npm run test:coverage` y en `coverage/index.html`, capturado en `evidencias/cobertura.png`). A pesar de eso, entendimos que tener 100 % de cobertura no significa que ya no existan errores. La cobertura muestra que el código fue ejecutado, pero no asegura que el resultado sea el correcto. Por ejemplo, si para RN-01 solo hubiéramos usado el factor 1,0, la línea `minutosSinTrafico / factorTrafico` habría quedado cubierta y la prueba habría pasado, aunque la operación siguiera estando mal. En este caso, la selección de los datos fue tan importante como el porcentaje de cobertura.

**7.** Para cada defecto encontrado, describan la cadena **error → defecto → falla** (Unidad 3): ¿qué equivocación humana lo originó, dónde está en el código y qué le pasaría al acudiente o al colegio si llega a producción?

- **DEF-01 (RN-01, eta.ts):** consideramos que el error humano fue interpretar o copiar mal la fórmula del tráfico. El defecto quedó en `src/eta.ts`, donde se divide `minutosSinTrafico` por `factorTrafico` en vez de multiplicarlo. La falla sería mostrarle al acudiente un tiempo de llegada menor al real.
- **DEF-02 (RN-06, validaciones.ts):** el error fue usar comparadores estrictos aunque la regla incluía los extremos. El defecto está en `src/validaciones.ts`, en la condición `latitud > -90 && latitud < 90`. La falla es que 90 y -90 se rechazan como coordenadas inválidas.
- **DEF-03 (RN-08, alertas.ts):** el error fue interpretar mal el límite de 15 minutos. El defecto está en `src/alertas.ts`, donde se usa `minutosRetraso >= 15` para retornar `'GRAVE'`. La falla es que un retraso de 15 minutos aparece como GRAVE cuando todavía debería ser LEVE.
- **DEF-04 (RN-11, notificador.ts):** el error fue no revisar la preferencia de notificaciones antes de enviar los mensajes. El defecto está en `src/notificador.ts`, porque el ciclo recorre todos los acudientes sin filtrar `notificacionesActivas`. La falla es que una persona que desactivó los avisos continúa recibiendo SMS.

**8.** ¿Su suite cumple el principio **FIRST**? Den un ejemplo de una prueba suya que cumpla cada letra, y digan si alguna prueba lo viola (por ejemplo, depender de `new Date()` sin fijar la hora).

Consideramos que nuestra suite sí cumple FIRST. Es Fast porque las pruebas corren rápido y no dependen de servicios reales; por ejemplo, `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula` solo hace cálculos en memoria. Es Independent porque cada prueba prepara sus propios datos y mocks. Es Repeatable porque `calcularHoraEstimadaLlegada_conDatosNormales_debeSumarMinutosAHoraActual` usa una fecha fija y no la hora del momento. Es Self-validating porque cada prueba usa `expect` para indicar automáticamente si pasa o falla. Finalmente, es Timely porque diseñamos las pruebas a partir del README antes de corregir la implementación. Además, procuramos que fueran completas al incluir casos normales, límites y errores. No encontramos una prueba que incumpliera este principio.

**9.** Supongan que el equipo de desarrollo corrige todos los defectos mañana. ¿Qué valor tiene conservar sus pruebas en el repositorio? ¿Qué pasaría si dentro de seis meses alguien vuelve a introducir el error de RN-01?

Aunque los defectos se corrijan, conservar las pruebas sirve para evitar que aparezcan nuevamente cuando se hagan cambios en el código. Si dentro de seis meses alguien vuelve a colocar una división en RN-01, `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula` fallará al ejecutar `npm test`. De esta manera, el equipo podría detectar el problema antes de publicar una nueva versión. Para nosotros, las pruebas no solo sirvieron para encontrar los errores actuales, sino también como una protección para cambios futuros.

**10.** Si por tiempo solo pudieran entregar **3 pruebas** de todo el repositorio, ¿cuáles escogerían y por qué? Justifiquen según el riesgo para los estudiantes y acudientes.

Si solo pudiéramos entregar tres pruebas, escogeríamos `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula` porque el tiempo estimado se usa después en alertas y notificaciones, y un resultado incorrecto puede parecer normal. También escogeríamos `notificarProximidad_conAcudienteConNotificacionesDesactivadas_noDebeEnviarleSMS`, ya que verifica que se respete una decisión del acudiente. Finalmente, elegiríamos `determinarNivelAlerta_conRetrasoDeQuinceMinutos_debeRetornarLeve`, porque una clasificación equivocada puede hacer que el colegio active un procedimiento que no corresponde. Pensamos que estas tres pruebas cubren los riesgos más directos para acudientes, estudiantes y personal del colegio.
