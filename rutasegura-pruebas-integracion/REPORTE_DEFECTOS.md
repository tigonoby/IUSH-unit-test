# Reporte de defectos de integración — RutaSegura v1.1

Integrantes:
- Jeniffer Cano Sandoval
- Santiago Gómez Cano

En total corrimos 24 pruebas: 21 pasan y 3 fallan. Las 3 que fallan corresponden a 2 defectos, porque el DEF-INT-01 lo detectan dos pruebas (una en el nivel 1 y otra en el nivel 2). Los dos defectos están en `MonitorRuta`, en la parte donde se conecta con los otros módulos. En los módulos que venían del taller unitario no encontramos defectos nuevos.

---

### DEF-INT-01

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-18. Por arrastre también afecta RN-01, RN-20 y RN-11. |
| Módulos involucrados (¿qué interfaz falla?) | `ProveedorGPS` → `MonitorRuta` → `eta`. El GPS entrega la velocidad en m/s (`PosicionGPS.velocidadMs`) y `calcularMinutosEstimados` la recibe en km/h. La conversión le toca a `MonitorRuta` y no la hace: le pasa el valor tal cual a `eta`. |
| Estrategia y nivel que lo detectó (top-down N1/N2, bottom-up) | Top-down N1, donde se ve el número mal calculado, y top-down N2, donde el mismo error ya sale en el texto del SMS. En bottom-up no apareció. |
| Prueba que lo detecta (nombre exacto del `it`) | `monitorear_conVelocidadEnMetrosPorSegundo_debeConvertirlaAKmhAntesDeCalcularETA` (N1) y `monitorear_debeEnviarSMSConLosMinutosCalculadosPorEtaYNoOtros` (N2). |
| Stubs / drivers usados y cómo se configuraron | `ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 10 })`, `RepositorioRutasStub` con `crearRuta()` y `ServicioTraficoStub(1.0)`. En N1 usamos `NotificadorStub` y en N2 el `NotificadorAcudientes` real con `MensajeriaStub`. Hora fija `HORA_ACTUAL` (06:30). |
| Resultado esperado (según README) | 10 m/s × 3.6 = 36 km/h. 1.322 km / 36 km/h × 60 = 2.2 min, que redondeado hacia arriba da 3 minutos y llegada a las 06:33. El SMS debería decir "RutaSegura: el bus WPX482 llegará en aproximadamente 3 minutos." |
| Resultado obtenido | 8 minutos y llegada a las 06:38, porque toma los 10 como si fueran km/h (1.322 / 10 × 60 = 7.93). Los dos SMS dicen "... aproximadamente 8 minutos." |
| ¿Lo habrían detectado las pruebas unitarias? ¿Por qué? | No. Por separado cada módulo cumple su contrato: `eta` calcula bien con km/h y el GPS entrega bien en m/s. El problema aparece cuando uno le pasa el dato al otro, y eso pasa dentro de `MonitorRuta`, que no existía en el taller unitario. |
| Severidad (Alta / Media / Baja) y por qué | Alta. Todos los ETA salen multiplicados por 3.6 y de ese valor dependen el SMS, el retraso y la alerta. Pasa en todas las rutas. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | El acudiente recibe "8 minutos" cuando el bus llega en 3. Peor aún, si el bus va lejos a 10 m/s (6 minutos reales) el sistema calcula 20 y no le manda el SMS, porque pasa el umbral de 10. Coordinación ve alertas que no son: en el escenario por defecto el retraso real es 3 (NINGUNA) y el sistema reporta 8 (LEVE). |
| Causa probable en el código (línea / condición) | `src/monitorRuta.ts:84`: `const velocidadKmh = posicion.velocidadMs;`. Falta convertir: `posicion.velocidadMs * 3.6`. |

---

### DEF-INT-02

| Campo | Detalle |
|---|---|
| Regla incumplida (RN-XX) | RN-20. Si el bus va adelantado el retraso debe ser 0, nunca negativo. |
| Módulos involucrados (¿qué interfaz falla?) | `MonitorRuta` → `alertas`. `determinarNivelAlerta` solo acepta retrasos mayores o iguales a 0 y lanza `RangeError` con un negativo (así quedó desde la v1.1). `MonitorRuta` resta la hora programada de la estimada sin limitar el resultado a 0 y le manda el negativo. |
| Estrategia y nivel que lo detectó (top-down N1/N2, bottom-up) | Top-down N1. En bottom-up no se podía ver porque el `driverCalculoLlegada` sí aplica `Math.max(0, …)` (línea 50), es decir, el driver cumple la regla y el módulo real no. |
| Prueba que lo detecta (nombre exacto del `it`) | `monitorear_conBusQueLlegaAntesDeLaHoraProgramada_debeReportarRetrasoCeroYAlertaNinguna` |
| Stubs / drivers usados y cómo se configuraron | `ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 10 })`, `ServicioTraficoStub(1.0)`, `NotificadorStub()` y `RepositorioRutasStub` con `crearRuta({ horaProgramadaLlegada: 06:45 })`. |
| Resultado esperado (según README) | Reporte con estado `EN_RUTA`, `minutosRetraso: 0` y `nivelAlerta: 'NINGUNA'`. El bus llega 06:33 y estaba programado a las 06:45. |
| Resultado obtenido | `monitorear` no devuelve reporte, la promesa termina en `RangeError: El retraso no puede ser negativo`. Con el DEF-INT-01 el retraso calculado es −7 (06:38 − 06:45) y sin él sería −12, así que falla igual en los dos casos. Este defecto no depende del otro. |
| ¿Lo habrían detectado las pruebas unitarias? ¿Por qué? | No. La prueba unitaria de `alertas` confirma que rechazar un negativo es lo correcto, porque así está especificado. El error está en quien la llama sin cumplir esa condición. |
| Severidad (Alta / Media / Baja) y por qué | Alta. Que un bus vaya adelantado es lo normal en una ruta bien operada, y justo en ese caso el monitoreo se cae completo: no hay reporte, ni alerta, ni SMS. |
| Falla que vería el usuario final (acudiente, conductor o coordinación) | Coordinación pierde el bus del seguimiento cuando la ruta va bien, aparece un error en vez del reporte. El acudiente no recibe el SMS aunque el bus esté a 3 minutos del paradero. |
| Causa probable en el código (línea / condición) | `src/monitorRuta.ts:104-107`: `Math.ceil(...)` sin límite inferior. Debería quedar `Math.max(0, Math.ceil(...))` antes de llamar a `determinarNivelAlerta`. |

---
