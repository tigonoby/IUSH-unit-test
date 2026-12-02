# Reporte de defectos y ambigüedades – Flujo de reserva

**Grupo 2 – Pruebas de integración (flujo de reserva)** · ASCAS12 · Unidad 4
Integrantes: Jeniffer Cano Sandoval · Juan Camilo Fernández · Santiago Gómez Cano

Todo lo que aparece aquí sale de ejecuciones reales de la suite
`tests/integracion/reserva.defectos.test.ts` (o de las sondas manuales que se indican) contra PostgreSQL
real en Docker. La salida completa está en `docs/evidencias/defectos-codigo-actual.txt` (código actual) y
`docs/evidencias/propuesta-verificada.txt` (copia con el patch aplicado).

Como el enunciado pide *documentar el defecto y proponer la corrección*, **no modificamos `src/`**. Las
pruebas que detectan defectos (las que llevan `[DEF-xx]` en el nombre) quedan **en rojo** con el código
actual y pasan cuando se aplica `docs/propuesta-correccion.patch`.

## Cómo reproducir

```bash
docker compose up -d --build
# Base de pruebas rutasegura_test (con TEST_DATABASE_URL se puede usar otra base ya creada)
npm run db:reset:test
npx jest tests/integracion/reserva.defectos.test.ts --runInBand
```

Para verificar la propuesta (en una rama aparte o en una copia de la carpeta, no en la entrega):

```bash
git apply docs/propuesta-correccion.patch      # toca src/ y db/init/01-esquema.sql
# Dentro del repositorio de GitHub el proyecto está en una subcarpeta; desde esa carpeta usar:
# git apply --directory=rutasegura-grupo2-integracion-reserva docs/propuesta-correccion.patch
npm run db:reset:test                           # recrea la BD con el índice nuevo
npx jest tests/integracion/reserva.defectos.test.ts --runInBand
```

Escalas usadas: **severidad** = impacto en el negocio o en los datos (Crítica: dinero o asientos
inconsistentes; Alta: el usuario recibe un resultado falso o se cobra mal; Media: error mal clasificado o
riesgo sin daño directo; Baja: cosmético). **Prioridad** = qué tan pronto hay que corregirlo.

## Resumen

| ID | Título | Componente | Severidad | Prioridad | Prueba que lo detecta | Estado hoy | Con el patch |
|---|---|---|---|---|---|---|---|
| DEF-01 | Doble venta del mismo asiento con dos reservas concurrentes (dos cobros) | `AsientosRepo.bloquear` | Crítica | Alta | CD-01 | Falla (2×201, 2 cobros) | Pasa |
| DEF-02 | Un rechazo concurrente deja LIBRE un asiento ya vendido y se revende | `AsientosRepo.bloquear` + `ReservaService` | Crítica | Alta | CD-02 | Falla (asiento LIBRE, 3er usuario 201) | Pasa |
| DEF-03 | Si el correo falla la API responde 500 aunque la reserva quedó pagada y confirmada | `ReservaService.reservar` (notificación) | Alta | Alta | CD-03b | Falla (500 "Error interno") | Pasa |
| DEF-04 | Reservar un viaje que ya salió responde 500 "Error interno" en vez de un error de negocio | `ReservaService.reservar` / `calcularTarifa` | Media | Media | CD-04a | Falla (500) | Pasa (409) |
| DEF-05 | El recargo de viernes/domingo depende de la zona horaria del servidor (en UTC cobra +20 % a un jueves 21:00) | `calcularTarifa` | Alta | Alta | CD-05 | Falla (95.000 vs 114.000) | Pasa |
| DEF-06 | El cobro HTTP se hace con la transacción abierta (conexión y bloqueo de fila retenidos durante la llamada externa) | `ReservaService.reservar` | Media | Media | Sonda manual (sin prueba en rojo) | Observado | No cubierto por el patch |
| DEF-07 | Vacío del flujo: una reserva EN_VERIFICACION deja el asiento BLOQUEADO para siempre, aunque venza el bloqueo | Flujo / falta proceso de conciliación | Alta | Media | CD-06 (caracterización); prueba de conciliación propuesta en un comentario de CD-06 | Comprobado | Fuera del patch (depende de una regla de negocio, ver A-03) |

Resultado de la suite con el código actual (la corrimos 7 veces contra `rutasegura_test`, siempre igual; las 7 quedaron registradas en `docs/evidencias/defectos-codigo-actual.txt`):

```
Tests:       5 failed, 4 passed, 9 total
```

---

## DEF-01 · Doble venta del mismo asiento con dos reservas concurrentes

- **Componente:** `src/repositorios/asientosRepo.ts`, método `bloquear`, líneas 7-19 (el `SELECT` de las
  líneas 8-12 y el `UPDATE` de las líneas 13-17 son dos sentencias separadas).
- **Precondiciones:** viaje PROGRAMADO con 40 asientos LIBRES (`crearViaje`), dos usuarios distintos
  (`regular@` y `frecuente@`), pasarela simulada con nock que **aprueba** dos cobros con 300 ms de latencia
  (para garantizar que las dos solicitudes se solapen).
- **Pasos:**
  1. Lanzar al mismo tiempo (`Promise.all`) `POST /reservas {viajeId, asiento: 7}` con cada usuario.
  2. Consultar en BD las reservas del asiento 7 y el estado del asiento.
  3. Contar cuántos cobros recibió la pasarela.
- **Resultado esperado:** enunciado, actividad 4: *«dos usuarios reservan el mismo asiento al mismo tiempo.
  Exactamente uno debe tener éxito»*. Es decir: un 201 CONFIRMADA y un 409, una sola reserva activa en BD y un
  solo cobro.
- **Resultado obtenido** (Jest, 7 de 7 corridas registradas en defectos-codigo-actual.txt, iguales):

  ```
  - Expected  - 4
  + Received  + 4

    Object {
  -   "cobrosRecibidosPorLaPasarela": 1,
  +   "cobrosRecibidosPorLaPasarela": 2,
      "codigosHttp": Array [
  +     201,
        201,
  -     409,
      ],
      "estadoAsiento": "VENDIDO",
  -   "reservasActivasEnBd": 1,
  -   "respuestasConfirmadas": 1,
  +   "reservasActivasEnBd": 2,
  +   "respuestasConfirmadas": 2,
    }
  ```

  Los dos usuarios reciben 201 CONFIRMADA, hay dos reservas CONFIRMADAS para el mismo asiento y a los dos se
  les cobró.
- **Severidad:** Crítica · **Prioridad:** Alta.
- **Prueba que lo detecta:** CD-01 `[DEF-01] dos usuarios reservan el mismo asiento a la vez con pago
  aprobado: debe haber un 201 y un 409, una sola reserva activa y un solo cobro (hoy se venden dos veces)`.
- **Causa raíz (verificada leyendo el código y con una sonda en `pg_stat_activity`):** `bloquear` primero
  lee el estado (`SELECT`, sin `FOR UPDATE`) y luego hace un `UPDATE` cuyo `WHERE` **no** incluye
  `estado = 'LIBRE'`. En READ COMMITTED las dos transacciones leen LIBRE (la de A todavía no ha hecho COMMIT).
  El `UPDATE` de B queda esperando el bloqueo de fila de A; cuando A confirma (asiento VENDIDO), el `UPDATE`
  de B se ejecuta igual porque su condición solo es `viaje_id` y `numero`, y pasa el asiento de VENDIDO a
  BLOQUEADO. B sigue el flujo, cobra y lo vuelve a poner VENDIDO. La sonda manual (dos reservas con 1,5 s de
  latencia de pasarela, consulta a los 700 ms; tabla resumida) mostró exactamente eso:

  ```
  state                 | wait_event_type | wait_event    | ultima_consulta
  'active'              | 'Lock'          | 'transactionid' | "UPDATE asientos SET estado = 'BLOQUEADO', bloqueado_hasta = now() + in"
  'idle in transaction' | 'Client'        | 'ClientRead'  | 'INSERT INTO reservas (usuario_id, viaje_id, asiento, valor, cupon, est'
  A: {"ms":3092,"status":201,"body":{...,"estado":"CONFIRMADA",...}}
  B: {"ms":1552,"status":201,"body":{...,"estado":"CONFIRMADA",...}}
  cobros totales: 2
  ```

  Una transacción espera en `Lock` dentro del `UPDATE` (ya pasó el `SELECT`) mientras la otra está
  `idle in transaction` esperando a la pasarela. Una termina a los ~1,5 s y la otra a los ~3 s: se
  serializan, pero la segunda no vuelve a comprobar que el asiento siga libre.
- **Corrección propuesta:** hacer `bloquear` atómico con un solo
  `UPDATE asientos SET ... WHERE viaje_id = $1 AND numero = $2 AND estado = 'LIBRE'` y devolver
  `rowCount === 1`. Postgres vuelve a evaluar el `WHERE` con la versión confirmada de la fila, así que B
  obtiene 0 filas y responde 409. Como respaldo, un índice único parcial
  `reservas(viaje_id, asiento) WHERE estado IN ('PENDIENTE','CONFIRMADA','EN_VERIFICACION')`, para que la
  BD nunca acepte dos reservas vivas del mismo asiento aunque otro código se equivoque (lo probamos a mano:
  la segunda inserción falla con `duplicate key value violates unique constraint "reservas_asiento_activo_uk"`,
  y con una RECHAZADA previa sí deja insertar).

## DEF-02 · Un rechazo concurrente deja LIBRE un asiento ya vendido (y se revende)

- **Componente:** `src/repositorios/asientosRepo.ts` `bloquear` (líneas 7-19) y
  `src/servicios/reservaService.ts` líneas 71-73 (`actualizarEstado(..., 'LIBRE')` sin condición).
- **Precondiciones:** viaje con asientos libres; usuario A con tarjeta `4111…` que la pasarela **aprueba**
  con 300 ms de latencia; usuario B con tarjeta `4000000000000002` que la pasarela **rechaza**
  (`cuandoTarjeta`); usuario C (`estudiante@`).
- **Pasos:**
  1. A envía `POST /reservas {asiento: 12}`; ~50 ms después B envía lo mismo.
  2. Consultar el estado del asiento 12.
  3. C intenta reservar el asiento 12 con pago aprobado.
- **Resultado esperado:** enunciado, paso 4 del flujo: *«Aprobado: reserva CONFIRMADA y asiento VENDIDO»*.
  Invariante: si existe una reserva CONFIRMADA, el asiento debe estar VENDIDO; por tanto C debe recibir 409 y
  no debe cobrársele.
- **Resultado obtenido** (Jest, 7 de 7 corridas registradas en defectos-codigo-actual.txt, iguales):

  ```
  - Expected  - 4
  + Received  + 4

    Object {
  -   "asientoTrasLaCarrera": "VENDIDO",
  +   "asientoTrasLaCarrera": "LIBRE",
      "bNoQuedaConfirmada": true,
  -   "cobrosAlTercerUsuario": 0,
  -   "codigoTercerUsuario": 409,
  -   "reservasConfirmadasEnBd": 1,
  +   "cobrosAlTercerUsuario": 1,
  +   "codigoTercerUsuario": 201,
  +   "reservasConfirmadasEnBd": 2,
      "respuestaA": "201 CONFIRMADA",
    }
  ```

  La sospecha se confirmó y es peor de lo que esperábamos: A queda CONFIRMADA pero el asiento queda LIBRE, y
  un tercer usuario lo compra (201, se le cobra). Es justo el síntoma del enunciado: *«asientos vendidos sin
  reserva confirmada»* visto desde el otro lado (reserva confirmada sin asiento vendido, y luego dos dueños).
- **Severidad:** Crítica · **Prioridad:** Alta.
- **Prueba que lo detecta:** CD-02 `[DEF-02] A paga aprobado y B (50 ms después) es rechazado en el mismo
  asiento: si hay reserva CONFIRMADA el asiento debe quedar VENDIDO (hoy el rechazo de B lo deja LIBRE y otro
  usuario lo vuelve a comprar)`.
- **Causa raíz:** la misma carrera de DEF-01. B pasa el `SELECT` cuando el asiento aún está LIBRE, su
  `UPDATE` espera a que A confirme y luego sobrescribe VENDIDO→BLOQUEADO. Al ser rechazado, B ejecuta
  `actualizarEstado(..., 'LIBRE')` sin comprobar que el bloqueo era suyo, y libera el asiento de A.
- **Corrección propuesta:** la misma de DEF-01 (con `bloquear` atómico B nunca obtiene el asiento: recibe 409
  y ni siquiera llega a la pasarela). Verificado con el patch: CD-02 pasa.

## DEF-03 · Si el correo falla, la API responde 500 aunque la reserva quedó pagada

- **Componente:** `src/servicios/reservaService.ts` líneas 89-92: `enviarConfirmacion` se llama **después**
  del COMMIT y sin `try/catch`; la excepción llega al manejador de `src/app.ts` (líneas 55-62), que responde
  500 "Error interno".
- **Precondiciones:** viaje con asientos libres; pasarela que aprueba; `notificador.fallar = true` (el doble
  lanza `Error('Servidor de correo no disponible')`).
- **Pasos:** `POST /reservas {asiento: 4}`; revisar la respuesta HTTP y el estado en BD.
- **Resultado esperado:** pregunta de análisis 2. Nuestra decisión: **no se revierte** la reserva, porque el
  dinero ya se cobró y el correo es secundario (se puede reintentar). Entonces la API debe responder
  **201 CONFIRMADA**. CD-03a verifica la parte de BD y **pasa hoy** (reserva CONFIRMADA, asiento VENDIDO,
  `bloqueado_hasta` nulo).
- **Resultado obtenido** (CD-03b):

  ```
  - Expected  - 2
  + Received  + 2

    Object {
  -   "estado": "CONFIRMADA",
  -   "status": 201,
  +   "estado": "Error interno",
  +   "status": 500,
    }
  ```

  La BD dice que la compra se hizo, pero el cliente recibe un 500. Lo más probable es que el usuario vuelva a
  intentar la compra (otro asiento, otro cobro) o reclame un cobro "fallido".
- **Severidad:** Alta · **Prioridad:** Alta.
- **Prueba que lo detecta:** CD-03b `[DEF-03] si el correo falla la API debe responder 201 CONFIRMADA (hoy
  responde 500 y el cliente cree que la compra falló aunque ya se cobró)`.
- **Causa raíz:** falta de manejo de error en el paso 5 del flujo.
- **Corrección propuesta:** envolver la notificación en `try/catch`, registrar el fallo
  (`console.error` con el id de la reserva, para reintentar) y responder normalmente. Lo ideal sería una
  tabla/cola de correos pendientes con reintentos, pero eso ya es diseño nuevo y lo dejamos como recomendación.

## DEF-04 · Reservar un viaje que ya salió responde 500 "Error interno"

- **Componente:** `src/servicios/reservaService.ts` líneas 35-41 (la consulta del viaje solo filtra
  `estado = 'PROGRAMADO'`, no la fecha) y líneas 52-59 (llamada a `calcularTarifa`);
  `src/dominio/tarifas.ts` línea 8 (`throw new Error('Fecha de viaje en el pasado')`).
- **Precondiciones:** viaje PROGRAMADO con `fecha_salida = now() - 1 hour` (`crearViaje({ salida: '-1 hour' })`).
- **Pasos:** `POST /reservas {asiento: 5}` con pasarela que aprueba.
- **Resultado esperado:** la reserva debe rechazarse con un **error de negocio 4xx** (la regla oficial de
  tarifas dice *«la fecha de viaje no puede estar en el pasado»*) y sin dejar nada en BD. El enunciado no dice
  qué código usar (ambigüedad A-02), así que la prueba acepta cualquier 4xx.
- **Resultado obtenido** (CD-04a):

  ```
    Object {
  -   "error": StringNotMatching /^Error interno$/,
  -   "es4xx": true,
  +   "error": "Error interno",
  +   "es4xx": false,
      "status": 500,
    }
  ```

  Con una sonda manual (sin silenciar `console.error`) confirmamos de dónde sale el 500:

  ```
  Error: Fecha de viaje en el pasado
      at calcularTarifa (src\dominio\tarifas.ts:8:23)
      at ReservaService.reservar (src\servicios\reservaService.ts:52:21)
      at async <anonymous> (src\rutas\reservas.ts:21:17)
  respuesta: 500 {"error":"Error interno"}
  ```

  La parte de BD está bien: CD-04b **pasa** (no queda reserva, el asiento vuelve a LIBRE por el ROLLBACK y la
  pasarela no recibe cobro). Ojo: el asiento sí alcanza a bloquearse antes del error; solo se salva por el
  ROLLBACK.
- **Severidad:** Media · **Prioridad:** Media.
- **Prueba que lo detecta:** CD-04a `[DEF-04] debe rechazarse con un error de negocio 4xx (hoy calcularTarifa
  lanza un Error genérico y la API responde 500 "Error interno")`.
- **Causa raíz:** la validación de fecha está solo dentro de `calcularTarifa` y lanza un `Error` genérico, que
  el manejador de Express convierte en 500. El servicio no valida la fecha de salida antes de bloquear.
- **Corrección propuesta:** en la consulta del viaje traer `v.fecha_salida <= now() AS ya_salio` y lanzar
  `ErrorNegocio(409, 'El viaje ya salió; no se puede reservar')` antes de bloquear el asiento.

## DEF-05 · El recargo de viernes/domingo depende de la zona horaria del servidor

- **Componente:** `src/dominio/tarifas.ts` línea 12: `const dia = fechaViaje.getDay();` (usa la zona horaria
  del proceso de Node).
- **Precondiciones:** viaje el **próximo jueves a las 21:00 hora Colombia**, guardado como timestamp absoluto
  (en la corrida: `2026-12-03 21:00:00-05`, que en UTC es viernes 4 a las 02:00). Usuario REGULAR, menos de
  15 días de anticipación, tarifa base 95.000. El contenedor `api` del docker-compose corre en UTC (lo
  comprobamos: `docker compose exec api` → `date` en UTC, `TZ` vacía, `Intl...timeZone = 'UTC'`).
- **Cómo lo probamos (y por qué no con `process.env.TZ` dentro de Jest):** primero comprobamos que Node sí
  cambia de zona en caliente fuera de Jest (`node -e`: `getDay()` del mismo instante da 4 con la zona local
  y 5 tras `process.env.TZ='UTC'`). Pero **dentro de Jest no funciona**: Jest le da a cada archivo de pruebas
  una copia de `process.env` (un Proxy de `jest-util`), así que asignar `TZ` no llega a Node; lo medimos y
  `getTimezoneOffset()` siguió en 300 después de poner `TZ='UTC'`. Por eso CD-05 hace cada reserva en un
  **proceso hijo** de Node que arranca con `TZ` ya definida (igual que el contenedor) y usa el mismo arnés
  (app real, nock y la BD de pruebas). El resultado incluye la zona que reportó cada hijo, para que se vea
  que de verdad corrieron en zonas distintas.
- **Pasos:** reservar el asiento 21 con la API en `America/Bogota` y el asiento 22 con la API en `UTC`;
  comparar `valor` en la respuesta y en BD.
- **Resultado esperado:** reglas oficiales de tarifas: *«Viajes en viernes o domingo: recargo del 20 %»*. Un
  jueves en Colombia no lleva recargo: los dos valores deben ser 95.000.
- **Resultado obtenido** (CD-05, 7 de 7 corridas registradas en defectos-codigo-actual.txt, iguales):

  ```
        "salida": "2026-12-03 21:00:00-05",
        "valorBogota": 95000,
  -   "valorUtc": 95000,
  +   "valorUtc": 114000,
      "valoresEnBd": Array [
  -     95000,
        95000,
  +     114000,
      ],
      "zonas": Array [
        "America/Bogota",
        "UTC",
      ],
  ```

  La sospecha se confirmó. Con el servidor en UTC, cualquier salida entre las 19:00 y las 23:59 hora Colombia
  cae en el día siguiente: los jueves y sábados por la noche se cobra un 20 % de más, y los viernes y domingos
  por la noche no se cobra el recargo. En los datos semilla hay una salida diaria a las 21:00 en cada ruta, así
  que esa salida queda mal cobrada los jueves, viernes, sábados y domingos.
- **Severidad:** Alta · **Prioridad:** Alta (afecta el valor cobrado en el ambiente desplegado con Docker).
- **Prueba que lo detecta:** CD-05 `[DEF-05] viaje un jueves 21:00 hora Colombia: el valor debe ser igual con
  la API en America/Bogota y en UTC, sin recargo (hoy en UTC getDay() da viernes y cobra +20 %)`.
- **Causa raíz:** `getDay()` depende de la zona horaria del proceso; el negocio (y los datos semilla, que crean
  los viajes `AT TIME ZONE 'America/Bogota'`) razonan en hora de Colombia.
- **Corrección propuesta:** calcular el día de la semana en `America/Bogota` con
  `Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', weekday: 'short' })`, independiente del servidor.
  (Este cambio toca el módulo de Tarifas del Grupo 1; lo dejamos como propuesta).

## DEF-06 · El cobro HTTP se hace con la transacción abierta

- **Componente:** `src/servicios/reservaService.ts` líneas 33-80: `BEGIN` → bloqueo → `INSERT` → **llamada
  HTTP a la pasarela (línea 67)** → `UPDATE`s → `COMMIT`.
- **Precondiciones / pasos:** sonda manual descrita en DEF-01 (dos reservas, pasarela con 1,5 s de latencia,
  consulta a `pg_stat_activity` a los 700 ms).
- **Resultado esperado:** el enunciado no lo dice explícitamente; es un riesgo de diseño. Una transacción de
  BD no debería quedar abierta esperando un servicio externo que puede tardar hasta 5 s.
- **Resultado obtenido:** la conexión de A aparece `idle in transaction` durante toda la espera de la pasarela,
  reteniendo el bloqueo de fila del asiento (la de B espera en `Lock`). Además, leyendo el código: si el
  `COMMIT` (línea 80) fallara después de un cobro aprobado, el `catch` hace `ROLLBACK` y quedaría **un cobro
  sin reserva**. Esto último no lo pudimos provocar con una prueba, así que lo reportamos como riesgo.
- **Severidad:** Media · **Prioridad:** Media.
- **Prueba que lo detecta:** ninguna en rojo (no hay una regla del enunciado contra la cual afirmarlo); la
  evidencia es la sonda. No lo medimos, pero con 10 conexiones en el pool (`DB_POOL_MAX: 10`) unos pocos cobros
  lentos simultáneos podrían agotar las conexiones; eso lo pueden ver mejor los grupos de carga y estrés.
- **Causa raíz:** el cobro está dentro de la transacción.
- **Corrección propuesta (no incluida en el patch, porque cambia el diseño del flujo):** partir en dos
  transacciones cortas: (1) bloquear asiento + crear reserva PENDIENTE + COMMIT; (2) cobrar fuera de la
  transacción; (3) nueva transacción para pasar a CONFIRMADA/RECHAZADA/EN_VERIFICACION, con el `UPDATE` del
  asiento condicionado a que siga BLOQUEADO para esa reserva.

## DEF-07 · Vacío: una reserva EN_VERIFICACION deja el asiento BLOQUEADO para siempre

- **Componente:** flujo completo. `AsientosRepo.bloquear` (líneas 8-12) ignora `bloqueado_hasta`, y en `src/`
  no hay ningún proceso que libere bloqueos vencidos ni que concilie las reservas EN_VERIFICACION (buscamos
  `bloqueado_hasta` y `EN_VERIFICACION` en `src/`: solo aparecen en `asientosRepo.ts` líneas 14 y 25 y en
  `reservaService.ts` línea 76).
- **Precondiciones:** pasarela en modo timeout (nock con respuesta a los 8 s; el cliente corta a los 5 s).
- **Pasos:**
  1. A reserva el asiento 30 → 201 EN_VERIFICACION.
  2. Forzar el vencimiento del bloqueo: `UPDATE asientos SET bloqueado_hasta = now() - interval '1 minute'`.
  3. C intenta reservar el asiento 30 con pago aprobado.
- **Resultado esperado:** el enunciado (pregunta 3) pregunta justamente qué pasa; no define la regla (A-03).
- **Resultado obtenido** (CD-06, prueba de **caracterización**, pasa hoy): el asiento sigue `BLOQUEADO` con
  `bloqueado_hasta` en el pasado, la reserva sigue `EN_VERIFICACION` y C recibe **409** (la pasarela no recibe
  cobro de C). Nada cambia nunca: el asiento queda perdido y la reserva "colgada", que es el otro síntoma
  del enunciado.
- **Severidad:** Alta · **Prioridad:** Media (necesita primero una decisión de negocio).
- **Prueba que lo detecta:** CD-06 `(caracterización) tras el timeout de la pasarela y con el bloqueo vencido,
  el asiento sigue BLOQUEADO, la reserva sigue EN_VERIFICACION y un tercer usuario recibe 409`. La prueba que haría falta
  cuando exista la conciliación quedó como prueba propuesta, descrita en un comentario de CD-06.
- **Causa raíz:** el flujo no define qué hacer al vencer el bloqueo de una reserva EN_VERIFICACION.
- **Corrección propuesta (no incluida en el patch):** un proceso de conciliación (job periódico) que tome las
  reservas EN_VERIFICACION con bloqueo vencido, consulte a la pasarela por `reservaId` y las pase a CONFIRMADA
  (asiento VENDIDO) o RECHAZADA (asiento LIBRE). **No** basta con que `bloquear` acepte asientos con
  `bloqueado_hasta` vencido: si el cobro de A sí se hizo, venderíamos el asiento dos veces.

---

## Ambigüedades

| ID | Ambigüedad | Qué hace hoy el código (evidencia) | Qué hicimos |
|---|---|---|---|
| A-01 | El enunciado define aprobado, rechazado y "sin respuesta en 5 s", pero no qué hacer si la pasarela **responde** con error 500. | Lo trata igual que el timeout: 201 EN_VERIFICACION y asiento BLOQUEADO (CD-06 variante error 500, pasa). `reservaService.ts` líneas 75-77: cualquier excepción → EN_VERIFICACION. | Lo dejamos como caracterización, sin inventar la regla. Nos parece razonable (no se sabe si cobró), pero hereda el vacío de DEF-07. |
| A-02 | Código HTTP para reservar un viaje que ya salió. | 500 "Error interno" (DEF-04). | La prueba acepta cualquier 4xx. En el patch usamos **409** (el recurso está en un estado que no permite la operación); 400 o 422 también serían defendibles. |
| A-03 | Qué pasa con un asiento EN_VERIFICACION cuando vence el bloqueo de 10 min (pregunta 3). | Queda BLOQUEADO para siempre (DEF-07). | Prueba de caracterización (CD-06) y prueba de conciliación propuesta, descrita en un comentario de CD-06. No lo corregimos porque primero hay que definir quién concilia y cómo. |
| A-04 | Pregunta 2: si el correo falla, ¿se revierte? El enunciado no lo decide ni define reintentos. | No revierte en BD, pero responde 500 (DEF-03). | Decidimos **no revertir** y responder 201; el reintento del correo queda como recomendación (cola de correos por reenviar). |
| A-05 | En qué zona horaria se evalúa "viernes o domingo". | Depende de la zona del servidor (DEF-05). | Asumimos hora de Colombia, porque la empresa opera en Colombia y los datos semilla crean los viajes en `America/Bogota`. |
| A-06 | La interfaz del enunciado es `bloquear(viajeId: string, asiento)`, sin conexión; el código usa `bloquear(db, viajeId: number, numero)`. | Diferencia de contrato, sin efecto funcional. | Solo lo anotamos; probamos el comportamiento, no la firma. |

## Propuesta de corrección (`docs/propuesta-correccion.patch`)

Diff unificado con rutas `a/…` `b/…` relativas a la raíz del repo. **No está aplicado al repo.**
Comprobamos `git apply --check` sobre una copia limpia de `src/` y `db/` (sin errores).

| Archivo | Cambio | Defecto |
|---|---|---|
| `src/repositorios/asientosRepo.ts` (`bloquear`, líneas 7-19 → 7-16) | Un solo `UPDATE ... WHERE ... AND estado = 'LIBRE'` y `return r.rowCount === 1` (se elimina el `SELECT` previo). | DEF-01, DEF-02 |
| `db/init/01-esquema.sql` (después de la tabla `reservas`, +4 líneas) | Índice único parcial `reservas_asiento_activo_uk` en `(viaje_id, asiento)` para PENDIENTE/CONFIRMADA/EN_VERIFICACION. | Respaldo de DEF-01/02 |
| `src/servicios/reservaService.ts` (consulta del viaje, líneas 36 y 42) | Trae `v.fecha_salida <= now() AS ya_salio` y lanza `ErrorNegocio(409, 'El viaje ya salió; no se puede reservar')` antes de bloquear. | DEF-04 |
| `src/servicios/reservaService.ts` (paso 5, líneas 90-99) | Notificación en `try/catch`; registra el fallo y responde normalmente. | DEF-03 |
| `src/dominio/tarifas.ts` (+8 líneas arriba, línea 20) | `diaSemanaColombia(fecha)` con `Intl.DateTimeFormat` en `America/Bogota` en lugar de `getDay()`. | DEF-05 |

En total: 4 archivos, 27 líneas agregadas y 11 quitadas. DEF-06 y DEF-07 quedan fuera a propósito (necesitan
rediseño o una decisión de negocio, ver sus fichas).

**Verificación:** copiamos el repo a una carpeta temporal, aplicamos el patch, recreamos `rutasegura_test_b`
con el esquema modificado y corrimos la suite de defectos 5 veces: `Tests: 9 passed, 9 total` en
las 5 (salida completa en `docs/evidencias/propuesta-verificada.txt`). En esa misma copia la suite completa
(`tests/ejemplo.test.ts`, `reserva.flujo.test.ts` y `reserva.defectos.test.ts`) quedó
`Tests: 31 passed, 31 total`, o sea que el patch no rompe las otras pruebas. Después volvimos a dejar
`rutasegura_test_b` con el esquema original.
