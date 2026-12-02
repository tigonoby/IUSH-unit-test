# Comparación de resultados en orden aleatorio (actividad 5)

**Grupo 2 – Pruebas de integración (flujo de reserva)** · ASCAS12 · Unidad 4

Este archivo lo generamos con un script (no a mano) leyendo las salidas reales de Jest:
- `docs/evidencias/02-aleatorio-semilla-11.txt`
- `docs/evidencias/02-aleatorio-semilla-777.txt`
- `docs/evidencias/02-aleatorio-semilla-98765.txt`

Comando de cada corrida (PowerShell: `$env:ORDEN_SEMILLA=<N>; npm run ...`):

```
ORDEN_SEMILLA=<N> npm run test:integracion:aleatorio -- --verbose --seed=<N> --colors=false
```

`--randomize --seed=<N>` baraja las pruebas dentro de cada archivo y el secuenciador (`tests/integracion/soporte/secuenciador-aleatorio.js`, semilla `ORDEN_SEMILLA`) baraja el orden de los archivos. Entre corridas no reiniciamos la base: cada prueba limpia y prepara sus datos.

## Orden de archivos y resumen de cada corrida

| Semilla | Seed que reporta Jest | Orden de archivos | Resumen de Jest |
|---|---|---|---|
| 11 | 11 | `reserva.flujo.test.ts` (PASS) → `reserva.defectos.test.ts` (FAIL) | 5 failed, 25 passed, 30 total |
| 777 | 777 | `reserva.defectos.test.ts` (FAIL) → `reserva.flujo.test.ts` (PASS) | 5 failed, 25 passed, 30 total |
| 98765 | 98765 | `reserva.defectos.test.ts` (FAIL) → `reserva.flujo.test.ts` (PASS) | 5 failed, 25 passed, 30 total |

## Resultado de cada prueba en las 3 corridas

La columna "pos." es la posición en que aparece la prueba en la lista de Jest de esa corrida (1 = primera). Jest agrupa la lista por bloque `describe`, pero dentro de cada bloque refleja el orden barajado. Nombres largos recortados con "…".

| # | Archivo | Prueba | Semilla 11 (pos.) | Semilla 777 (pos.) | Semilla 98765 (pos.) | ¿Igual? |
|---|---|---|---|---|---|---|
| 1 | `reserva.defectos.test.ts` | CD-01 [DEF-01] dos usuarios reservan el mismo asiento a la vez con pago aprobado: debe haber u… | FALLA (22) | FALLA (1) | FALLA (1) | sí |
| 2 | `reserva.defectos.test.ts` | CD-02 [DEF-02] A paga aprobado y B (50 ms después) es rechazado en el mismo asiento: si hay re… | FALLA (23) | FALLA (2) | FALLA (2) | sí |
| 3 | `reserva.defectos.test.ts` | CD-03a la reserva NO se revierte: en BD queda CONFIRMADA y el asiento VENDIDO | pasa (30) | pasa (4) | pasa (4) | sí |
| 4 | `reserva.defectos.test.ts` | CD-03b [DEF-03] si el correo falla la API debe responder 201 CONFIRMADA (hoy responde 500 y el… | FALLA (29) | FALLA (3) | FALLA (3) | sí |
| 5 | `reserva.defectos.test.ts` | CD-04a [DEF-04] debe rechazarse con un error de negocio 4xx (hoy calcularTarifa lanza un Error… | FALLA (27) | FALLA (7) | FALLA (7) | sí |
| 6 | `reserva.defectos.test.ts` | CD-04b no deja nada en BD: sin reserva, asiento LIBRE y sin cobro | pasa (28) | pasa (8) | pasa (6) | sí |
| 7 | `reserva.defectos.test.ts` | CD-05 [DEF-05] viaje un jueves 21:00 hora Colombia: el valor debe ser igual con la API en Amer… | FALLA (24) | FALLA (9) | FALLA (5) | sí |
| 8 | `reserva.defectos.test.ts` | CD-06 (caracterización) tras el timeout de la pasarela y con el bloqueo vencido, el asiento si… | pasa (26) | pasa (5) | pasa (9) | sí |
| 9 | `reserva.defectos.test.ts` | CD-06 (caracterización, ambigüedad A-01) un error 500 de la pasarela se trata igual que un tim… | pasa (25) | pasa (6) | pasa (8) | sí |
| 10 | `reserva.flujo.test.ts` | CI-01 · pago aprobado → reserva CONFIRMADA y asiento VENDIDO en BD | pasa (13) | pasa (27) | pasa (27) | sí |
| 11 | `reserva.flujo.test.ts` | CI-02 · pago rechazado → reserva RECHAZADA y asiento LIBRE en BD | pasa (12) | pasa (28) | pasa (30) | sí |
| 12 | `reserva.flujo.test.ts` | CI-03 · pago timeout → reserva EN_VERIFICACION y asiento BLOQUEADO en BD | pasa (11) | pasa (26) | pasa (28) | sí |
| 13 | `reserva.flujo.test.ts` | CI-04 (A-01, no especificado) · pago error500 → reserva EN_VERIFICACION y asiento BLOQUEADO en… | pasa (14) | pasa (29) | pasa (29) | sí |
| 14 | `reserva.flujo.test.ts` | CI-05 · asiento ya VENDIDO por una compra previa → 409 y sin segundo cobro | pasa (15) | pasa (18) | pasa (12) | sí |
| 15 | `reserva.flujo.test.ts` | CI-06 · asiento BLOQUEADO por una reserva EN_VERIFICACION → 409 y sin reserva nueva | pasa (17) | pasa (20) | pasa (14) | sí |
| 16 | `reserva.flujo.test.ts` | CI-07 · viaje inexistente → 404, 0 reservas y sin cobro | pasa (1) | pasa (24) | pasa (10) | sí |
| 17 | `reserva.flujo.test.ts` | CI-08 · viaje CANCELADO → 404, asiento intacto y 0 reservas | pasa (2) | pasa (25) | pasa (11) | sí |
| 18 | `reserva.flujo.test.ts` | CI-09 · asiento 0 no existe en el viaje → 409 y 0 reservas | pasa (18) | pasa (21) | pasa (15) | sí |
| 19 | `reserva.flujo.test.ts` | CI-09 · asiento 41 no existe en el viaje → 409 y 0 reservas | pasa (16) | pasa (19) | pasa (13) | sí |
| 20 | `reserva.flujo.test.ts` | CI-10 · asiento liberado por pago rechazado lo compra otro usuario → 1 RECHAZADA + 1 CONFIRMADA | pasa (21) | pasa (30) | pasa (26) | sí |
| 21 | `reserva.flujo.test.ts` | CI-11 · asiento decimal → 400, BD sin cambios y sin cobro | pasa (9) | pasa (12) | pasa (22) | sí |
| 22 | `reserva.flujo.test.ts` | CI-11 · con esquema distinto a Bearer → 401, BD sin cambios y sin cobro | pasa (8) | pasa (15) | pasa (17) | sí |
| 23 | `reserva.flujo.test.ts` | CI-11 · con token inválido → 401, BD sin cambios y sin cobro | pasa (3) | pasa (13) | pasa (20) | sí |
| 24 | `reserva.flujo.test.ts` | CI-11 · cuerpo vacío → 400, BD sin cambios y sin cobro | pasa (6) | pasa (17) | pasa (23) | sí |
| 25 | `reserva.flujo.test.ts` | CI-11 · sin cabecera Authorization → 401, BD sin cambios y sin cobro | pasa (7) | pasa (10) | pasa (19) | sí |
| 26 | `reserva.flujo.test.ts` | CI-11 · sin tarjeta → 400, BD sin cambios y sin cobro | pasa (10) | pasa (16) | pasa (18) | sí |
| 27 | `reserva.flujo.test.ts` | CI-11 · tarjeta numérica → 400, BD sin cambios y sin cobro | pasa (4) | pasa (11) | pasa (16) | sí |
| 28 | `reserva.flujo.test.ts` | CI-11 · viajeId como texto → 400, BD sin cambios y sin cobro | pasa (5) | pasa (14) | pasa (21) | sí |
| 29 | `reserva.flujo.test.ts` | CI-12 · GET /reservas/:id de una reserva EN_VERIFICACION refleja ese estado de la BD | pasa (19) | pasa (22) | pasa (25) | sí |
| 30 | `reserva.flujo.test.ts` | CI-12 · GET /reservas/:id devuelve lo que quedó en BD; otro cliente recibe 403 | pasa (20) | pasa (23) | pasa (24) | sí |

## Conclusión

- Pruebas comparadas: 30. Con el mismo resultado en las 3 corridas: 30.
- Órdenes de archivos distintos que se ejecutaron: 2.
- Líneas de resumen de Jest distintas entre corridas: 1 (5 failed, 25 passed, 30 total).

Cada prueba dio el mismo resultado en las tres corridas aunque el orden de los archivos y el de las pruebas dentro de cada archivo cambió. Las que pasan pasan siempre y las que fallan son siempre las mismas cinco que marcamos con `[DEF-xx]`, que fallan por los defectos del código y no por el orden. Con eso damos por demostrado el aislamiento: ninguna prueba depende de datos que deje otra, porque cada una limpia la base en `beforeEach` (`limpiarBase`) y crea su propio viaje.
