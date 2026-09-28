# Reporte de defectos — RutaSegura

Integrantes:
- Santiago Gómez Cano (santiagomez924@gmail.com)
- Jennifer Cano Sandoval

Reporten aquí cada prueba que falla porque el código no cumple la especificación. Copien el bloque por cada defecto.

---

### DEF-01

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-01 |
| Función | `calcularMinutosEstimados` (src/eta.ts) |
| Prueba que lo detecta (nombre exacto del `it`) | `calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula`, `calcularMinutosEstimados_conOtroCasoFeliz_debeCalcularSegunFormula` y `calcularMinutosEstimados_conFactorEnLimiteSuperior_debeCalcular` |
| Datos de entrada | velocidad=40 km/h, distancia=10 km, factor=1.5 |
| Resultado esperado (según README) | 23 minutos ((10/40)×60×1.5 = 22.5 → redondeado hacia arriba = 23) |
| Resultado obtenido | 10 minutos |
| Severidad (Alta / Media / Baja) y por qué | Alta: el ETA que le llega al acudiente queda por debajo del real casi siempre que hay tráfico, así que la app da una falsa sensación de que el bus llega antes. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | El acudiente ve un tiempo de llegada mucho menor al real y puede no estar listo cuando el bus ya está ahí, o confiarse y llegar tarde al paradero. |
| Causa probable en el código (línea / condición) | src/eta.ts, línea 32-33: `minutosSinTrafico / factorTrafico` divide por el factor de tráfico en vez de multiplicar. El tráfico debería aumentar el tiempo, no reducirlo. |

---

### DEF-02

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-06 |
| Función | `validarCoordenadas` (src/validaciones.ts) |
| Prueba que lo detecta (nombre exacto del `it`) | `validarCoordenadas_conLatitudEnLimiteSuperior_debeRetornarTrue` y `validarCoordenadas_conLatitudEnLimiteInferior_debeRetornarTrue` |
| Datos de entrada | latitud=90, longitud=0 (también falla con latitud=-90) |
| Resultado esperado (según README) | `true` (el README indica límites incluidos: [-90, 90]) |
| Resultado obtenido | `false` |
| Severidad (Alta / Media / Baja) y por qué | Media: solo afecta a un bus que reporte exactamente en los polos geográficos, algo muy raro en la operación real del colegio, pero igual incumple lo que dice el README. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | Una coordenada que en realidad es válida (justo en el límite) quedaría rechazada, y podría disparar una alerta de "GPS inválido" sin que lo sea. |
| Causa probable en el código (línea / condición) | src/validaciones.ts, línea 13: `latitud > -90 && latitud < 90` usa comparadores estrictos (`>`, `<`) en vez de inclusivos (`>=`, `<=`). La longitud sí quedó bien hecha, con `>=`/`<=`. |

---

### DEF-03

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-08 |
| Función | `determinarNivelAlerta` (src/alertas.ts) |
| Prueba que lo detecta (nombre exacto del `it`) | `determinarNivelAlerta_conRetrasoDeQuinceMinutos_debeRetornarLeve` |
| Datos de entrada | minutosRetraso = 15 |
| Resultado esperado (según README) | `'LEVE'` ("más de 5 y hasta 15, incluido, → LEVE") |
| Resultado obtenido | `'GRAVE'` |
| Severidad (Alta / Media / Baja) y por qué | Media: solo pasa en el valor exacto de 15 minutos, para 14 o 16 funciona bien. Aun así clasifica mal la severidad justo en el límite. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | La coordinación vería una alerta GRAVE para un retraso que, según la política del colegio, todavía debería ser LEVE, y eso podría disparar un protocolo de escalamiento que no hacía falta. |
| Causa probable en el código (línea / condición) | src/alertas.ts, línea 18: `if (minutosRetraso >= 15) return 'GRAVE'` debería ser `> 15`, porque el límite 15 pertenece a LEVE según el README. |

---

### DEF-04

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-11 |
| Función | `NotificadorAcudientes.notificarProximidad` (src/notificador.ts) |
| Prueba que lo detecta (nombre exacto del `it`) | `notificarProximidad_conAcudienteConNotificacionesDesactivadas_noDebeEnviarleSMS` |
| Datos de entrada | Dos acudientes: uno con `notificacionesActivas: false`, otro con `true`; minutosEstimados=5 |
| Resultado esperado (según README) | 1 SMS enviado (solo al acudiente con `notificacionesActivas === true`) |
| Resultado obtenido | 2 SMS enviados (también le llega al que tiene las notificaciones desactivadas) |
| Severidad (Alta / Media / Baja) y por qué | Alta: no respeta una preferencia explícita del usuario (tema de privacidad/consentimiento), y no es un caso raro: pasa siempre que hay alguien con notificaciones apagadas en la lista. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | Un acudiente que desactivó las notificaciones seguiría recibiendo SMS del bus igual, lo cual no respeta lo que configuró y puede generarle molestia. |
| Causa probable en el código (línea / condición) | src/notificador.ts, dentro del `for (const acudiente of acudientes)`: nunca se filtra por `acudiente.notificacionesActivas` antes de llamar a `this.mensajeria.enviarSMS`. Falta algo como `if (!acudiente.notificacionesActivas) continue;`. |

---
