# Grupo 2 · Pruebas de integración del flujo de reserva

**Aseguramiento de la Calidad del Software (ASCAS12) · Unidad 4 · Taller grupal de pruebas**
Integrantes: Jeniffer Cano Sandoval · Juan Camilo Fernández · Santiago Gómez Cano
Docente: Andrés Felipe Díaz Monsalve
Repositorio: https://github.com/tigonoby/IUSH-unit-test/tree/master/rutasegura-grupo2-integracion-reserva

> Esta sección es nuestra. Lo que sigue después de la línea horizontal es el README original del docente, sin cambios.

## Qué probamos

Probamos la colaboración real entre los componentes de `ReservaService.reservar` (bloquear asiento → reserva PENDIENTE →
cobro → CONFIRMADA / RECHAZADA / EN_VERIFICACION → notificación). Estrategia **ascendente**: Express, JWT, `ReservaService`,
`AsientosRepo`, `ReservasRepo`, `calcularTarifa`, el cliente `HttpPagoGateway` y PostgreSQL (`rutasegura_test`) son **reales**;
solo se simulan los sistemas externos: la pasarela de pagos con **nock** a nivel HTTP (modos aprobado, rechazado, timeout y
error 500) y el notificador con un doble en memoria (`NotificadorEspia`). Cada caso revisa el **estado final en la BD**
(`reservas`, `asientos`, `bloqueado_hasta`), los cobros que recibió la pasarela y los correos enviados, no solo la respuesta HTTP.

- `tests/integracion/reserva.flujo.test.ts`: CI-01 a CI-12, 21 pruebas del flujo funcional (todas pasan).
- `tests/integracion/reserva.defectos.test.ts`: CD-01 a CD-06, 9 pruebas de defectos, concurrencia y vacíos del flujo
  (5 fallan a propósito y 4 pasan).

El informe con el diseño de casos, las evidencias, el reporte de defectos y las respuestas a las preguntas está en
`docs/Informe_Grupo2_ASCAS12.pdf`.

## Cómo ejecutar

Requisitos: Node.js 20 o superior y Docker con Docker Compose.

El proyecto vive en la carpeta `rutasegura-grupo2-integracion-reserva/` del repositorio
https://github.com/tigonoby/IUSH-unit-test. **Todos los comandos se corren desde esa carpeta**:

```bash
git clone https://github.com/tigonoby/IUSH-unit-test.git
cd IUSH-unit-test/rutasegura-grupo2-integracion-reserva
```

**PowerShell**

```powershell
npm install
docker compose up -d --build          # db (5432), pasarela (4000) y api (3000)
npm run db:reset:test                 # recrea la base rutasegura_test con el esquema y los datos semilla
npm run test:integracion              # jest tests/integracion --runInBand

# Orden aleatorio con semilla (archivos barajados por el secuenciador y pruebas por --randomize)
$env:ORDEN_SEMILLA=777; npm run test:integracion:aleatorio -- --seed=777
Remove-Item Env:ORDEN_SEMILLA         # para no dejar la variable puesta
```

**bash**

```bash
npm install
docker compose up -d --build
npm run db:reset:test
npm run test:integracion

ORDEN_SEMILLA=777 npm run test:integracion:aleatorio -- --seed=777
```

Otras opciones útiles:

- Un solo archivo: `npx jest tests/integracion/reserva.defectos.test.ts --runInBand`.
- Otra base de pruebas: definir `TEST_DATABASE_URL` (por defecto `postgres://ruta:ruta@127.0.0.1:5432/rutasegura_test`);
  la usan tanto las pruebas como `npm run db:reset:test`.
- Las semillas que usamos para la evidencia fueron 11, 777 y 98765. Si no se define `ORDEN_SEMILLA`, el secuenciador usa la
  hora actual y la imprime al inicio (`[secuenciador] semilla=...`).
- No hace falta reiniciar la base entre corridas: cada prueba limpia y prepara sus propios datos (`limpiarBase` + `crearViaje`).

Resultado esperado con el código actual:

```
Tests:       5 failed, 25 passed, 30 total
```

npm termina con código 1 **a propósito**, por las pruebas en rojo que se explican abajo.

### Por qué 127.0.0.1 y no localhost

En el equipo donde desarrollamos (Windows con WSL), el puerto `[::1]:5432` lo ocupa el relay de WSL; si `localhost` se resuelve
a IPv6, la conexión no llega al PostgreSQL de Docker. Por eso el arnés (`tests/integracion/soporte/entorno.ts`) y el script
`scripts/reset-db-test.ts` usan `127.0.0.1`, que funciona igual en cualquier sistema.

## Pruebas que quedan en rojo a propósito

El enunciado del Grupo 2 pide *documentar el defecto y proponer la corrección*, así que **no modificamos `src/`**. Las pruebas
que tienen `[DEF-xx]` en el nombre están escritas contra lo que dice el enunciado y fallan porque detectan un defecto real:

| Prueba | Defecto | Qué pasa hoy |
|---|---|---|
| CD-01 | DEF-01 | Dos reservas simultáneas del mismo asiento: ambas 201 CONFIRMADA, 2 reservas activas y 2 cobros |
| CD-02 | DEF-02 | Un rechazo concurrente deja LIBRE un asiento ya vendido y un tercer usuario lo vuelve a comprar |
| CD-03b | DEF-03 | Si el correo falla, la API responde 500 aunque la reserva quedó CONFIRMADA y cobrada |
| CD-04a | DEF-04 | Reservar un viaje que ya salió responde 500 "Error interno" en vez de un error 4xx |
| CD-05 | DEF-05 | Con la API en UTC, un jueves 21:00 hora Colombia se cobra con recargo de viernes (114.000 en vez de 95.000) |

Las fichas completas (pasos, resultado esperado y obtenido, causa, severidad y prioridad), DEF-06, DEF-07 y las ambigüedades
A-01 a A-06 están en `docs/defectos.md`. CD-06 es una prueba de caracterización del vacío EN_VERIFICACION (pasa); la prueba que haría
falta cuando exista un proceso de conciliación quedó como prueba propuesta, descrita en un comentario de CD-06.

## Cómo verificar la propuesta de corrección

`docs/propuesta-correccion.patch` toca `src/repositorios/asientosRepo.ts`, `src/servicios/reservaService.ts`,
`src/dominio/tarifas.ts` (módulo de Tarifas del Grupo 1, lo dejamos como propuesta) y `db/init/01-esquema.sql` (índice único
parcial). **Apliquen el patch en una rama aparte o en una copia de la carpeta**, nunca sobre la entrega. Las rutas del patch
son relativas a la carpeta del proyecto; como dentro del repositorio de GitHub esa carpeta es una subcarpeta, `git apply` necesita
`--directory` (sin esa opción no aplica nada y tampoco avisa). Desde `rutasegura-grupo2-integracion-reserva/`:

```bash
git checkout -b prueba-propuesta
git apply --directory=rutasegura-grupo2-integracion-reserva docs/propuesta-correccion.patch
# En una copia de la carpeta fuera de cualquier repositorio git basta con: git apply docs/propuesta-correccion.patch
npm run db:reset:test                         # necesario: el esquema cambia (índice reservas_asiento_activo_uk)
npx jest tests/integracion/reserva.defectos.test.ts --runInBand   # esperado: 9 passed, 9 total
npx jest --runInBand                                              # esperado: 31 passed, 31 total
```

Para volver al estado original: el mismo `git apply` con `-R` (o `git checkout -- .` en la rama, o borrar la copia) y otra vez
`npm run db:reset:test`, para quitar el índice de la base. Nuestra corrida de esta verificación está en
`docs/evidencias/propuesta-verificada.txt`.

## Mapa de carpetas (lo que agregamos)

```
tests/integracion/
  reserva.flujo.test.ts            CI-01 a CI-12: flujo funcional y estado final en BD
  reserva.defectos.test.ts         CD-01 a CD-06: concurrencia, defectos y vacíos del flujo
  soporte/entorno.ts               Arnés: app real, pasarela con nock (4 modos), NotificadorEspia, limpiarBase, crearViaje, consultas a la BD
  soporte/secuenciador-aleatorio.js  Baraja el orden de los archivos con la semilla ORDEN_SEMILLA
scripts/reset-db-test.ts           npm run db:reset:test (recrea rutasegura_test usando 127.0.0.1)
docs/
  Informe_Grupo2_ASCAS12.pdf       Informe del taller (máximo 8 páginas)
  informe/informe.html             Fuente del informe (el PDF se genera imprimiendo este HTML)
  defectos.md                      Reporte de defectos DEF-01 a DEF-07 y ambigüedades A-01 a A-06
  propuesta-correccion.patch       Corrección propuesta (no aplicada)
  diagrama-componentes.png/.svg    Diagrama de componentes: reales y simulados
  evidencias/                      Salidas reales de Jest y psql (.txt/.md) y capturas (img/)
  evidencias/scripts/              Scripts que reproducen CD-01 y CD-06 fuera de Jest y dejan los datos en la BD para consultarlos con psql
```

Los scripts de `docs/evidencias/scripts/` se corren con `npx tsx docs/evidencias/scripts/reproducir-concurrencia.ts` (o
`reproducir-en-verificacion.ts`) después de `npm run db:reset:test`; como dejan datos en la base, conviene volver a correr
`npm run db:reset:test` al terminar.

También cambiamos `package.json` (scripts `db:reset:test`, `test:integracion` y `test:integracion:aleatorio`) y
`jest.config.js` (`maxWorkers: 1`, porque los dos archivos comparten la misma base).

---

# RutaSegura · Código base del taller de pruebas (ASCAS12)

RutaSegura es una plataforma de venta de tiquetes de bus intermunicipal. Este repositorio es el **sistema bajo prueba** común para todos los grupos del taller. Ustedes **no tienen que construir la aplicación**: deben probarla según el enunciado que les correspondió.

> El código puede contener defectos. Encontrarlos, documentarlos y demostrarlos con pruebas es parte del trabajo.

## Requisitos

- Node.js 20 o superior
- Docker y Docker Compose
- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (solo grupos de carga y estrés)

## Puesta en marcha

```bash
npm install
docker compose up -d --build      # base de datos, pasarela simulada y API
curl http://localhost:3000/salud  # {"estado":"ok"}
```

| Servicio | URL | Descripción |
|---|---|---|
| API | http://localhost:3000 | Express + TypeScript |
| Pasarela simulada | http://localhost:4000 | Pagos y reembolsos de mentiras, sin dependencias |
| PostgreSQL | localhost:5432 | Usuario `ruta`, clave `ruta`, bases `rutasegura` y `rutasegura_test` |

Para desarrollar con recarga automática fuera de Docker: `docker compose up -d db pasarela` y luego `npm run dev`.

Las fechas de los viajes se generan desde el día en que se crea la base hasta 60 días después. Si pasa el tiempo y ya no hay viajes futuros, recree los datos con `npm run db:reset`.

## Estructura

```
src/
  dominio/          Lógica pura: tarifas.ts, reembolsos.ts, edad.ts
  repositorios/     Acceso a datos: asientosRepo.ts, reservasRepo.ts
  servicios/        Flujos de negocio: reservaService.ts, cancelacionService.ts
  integraciones/    Pasarela de pagos, pasarela de reembolsos, notificador, bonos
  rutas/            Endpoints de Express
  app.ts            crearApp(dependencias): arma la aplicación (útil para Supertest)
  server.ts         Arranque real con las dependencias HTTP
db/init/            Esquema y datos de ejemplo
pasarela-mock/      Pasarela simulada
tests/              Aquí van sus pruebas de Jest
k6/                 Aquí van sus scripts de k6 (incluye humo.js)
```

## API

| Método | Ruta | Autenticación | Descripción |
|---|---|---|---|
| POST | `/auth/login` | No | `{ email, clave }` → `{ token }` |
| GET | `/viajes?origen=&destino=&fecha=AAAA-MM-DD` | No | Viajes del día con asientos libres |
| GET | `/viajes/{id}/asientos` | No | Mapa de asientos del viaje |
| POST | `/reservas` | Bearer | `{ viajeId, asiento, tarjeta, cupon? }` → `201 { reservaId, estado, valor }` |
| GET | `/reservas/{id}` | Bearer | Detalle de la reserva |
| POST | `/reservas/{id}/cancelacion` | Bearer | Cabecera `Idempotency-Key` obligatoria. Cuerpo `{ porEmpresa? }` (solo operador) |

Ejemplo rápido:

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"regular@rutasegura.test","clave":"Clave123*"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')

# Use una fecha futura dentro de los próximos 60 días
curl "localhost:3000/viajes?origen=Medell%C3%ADn&destino=Bogot%C3%A1&fecha=2026-12-20"

# viajeId: tome un id de la respuesta anterior
curl -X POST localhost:3000/reservas -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"viajeId": 20, "asiento": 5, "tarjeta": "4111111111111111"}'
```

### Datos de prueba

**Usuarios** (clave de todos: `Clave123*`):

| Correo | Tipo | Rol |
|---|---|---|
| regular@rutasegura.test | REGULAR | CLIENTE |
| estudiante@rutasegura.test | ESTUDIANTE | CLIENTE |
| adulto.mayor@rutasegura.test | ADULTO_MAYOR | CLIENTE |
| frecuente@rutasegura.test | FRECUENTE | CLIENTE |
| operador@rutasegura.test | REGULAR | OPERADOR |
| usuario1@rutasegura.test … usuario1000@rutasegura.test | variado | CLIENTE |

**Rutas** (ambos sentidos): Medellín–Bogotá, Medellín–Cali, Medellín–Cartagena, Medellín–Manizales, Medellín–Pereira, Bogotá–Cali, Bogotá–Bucaramanga, Bogotá–Pereira, Cali–Pereira, Cartagena–Santa Marta. Ocho salidas diarias (5, 7, 9, 11, 13, 15, 18 y 21 h) y 40 asientos por viaje.

**Tarjetas de la pasarela simulada**:

| Tarjeta | Resultado |
|---|---|
| 4111111111111111 | Aprobada |
| 4000000000000002 | Rechazada |
| 4000000000000119 | No responde (8 s) |
| 4000000000000127 | Error 500 |
| Cualquier otra | Aprobada |

La cabecera `X-Simular: aprobado | rechazado | timeout | error` fuerza el resultado de `/pagos` y `/reembolsos`. `GET http://localhost:4000/_registro` muestra las solicitudes que recibió la pasarela (sirve como evidencia) y `DELETE /_registro` lo limpia.

## Pruebas

```bash
npm test            # ejecuta tests/**/*.test.ts
npm run test:cov    # con reporte de cobertura en coverage/
```

### Pruebas unitarias

Las funciones de `src/dominio` son puras: no necesitan base de datos ni red. Impórtenlas directamente (vea `tests/ejemplo.test.ts`).

### Pruebas de integración

1. Prepare la base de pruebas (una sola vez, o cada vez que quiera dejarla limpia):
   ```bash
   DATABASE_URL=postgres://ruta:ruta@localhost:5432/rutasegura_test npm run db:reset
   ```
2. Arme la aplicación con `crearApp` y reemplace las dependencias que necesite simular:
   ```ts
   import request from 'supertest';
   import { crearApp } from '../src/app';
   import { crearPool } from '../src/db';
   import { HttpPagoGateway } from '../src/integraciones/pagoGateway';
   import { HttpPasarelaReembolsos } from '../src/integraciones/pasarelaReembolsos';

   const pool = crearPool('postgres://ruta:ruta@localhost:5432/rutasegura_test');
   const app = crearApp({
     pool,
     pagos: new HttpPagoGateway('http://pasarela.test', 5000),            // interceptada con nock
     reembolsos: new HttpPasarelaReembolsos('http://pasarela.test', 5000),
     notificador: { enviarConfirmacion: async () => {} },
     jwtSecret: 'pruebas',
   });
   afterAll(() => pool.end());
   ```
   Los clientes HTTP usan `node:http`, así que `nock` (incluido en las dependencias) o `msw` pueden interceptarlos. También pueden usar `ReservaService` o `CancelacionService` directamente, sin pasar por HTTP.

### Pruebas de carga y estrés

- Ejecuten siempre contra la API en Docker: tiene un límite fijo de **1 CPU y 512 MB** para que los resultados sean comparables entre equipos. Anoten además las características de su equipo.
- Verifiquen primero que todo funciona con `k6 run k6/humo.js`.
- Usen fechas futuras en las búsquedas y en las reservas.
- Para las compras, cada usuario virtual debe iniciar sesión (`usuario1` … `usuario1000`) y escoger viaje y asiento distintos; si no, la mayoría de las respuestas serán 409.
- Variables útiles para experimentar: `DB_POOL_MAX` (tamaño del pool, por defecto 10) y `LATENCIA_MS` de la pasarela (por defecto 150). Si las cambian, repórtenlo.
- Después de cada ejecución pueden revisar la integridad de los datos con SQL, por ejemplo:
  ```bash
  docker compose exec db psql -U ruta -d rutasegura
  ```

## Reglas del taller

- No modifiquen `src/` salvo para corregir defectos que hayan documentado, y solo si su enunciado lo pide.
- Las pruebas deben poder ejecutarse con los comandos de este README (o los que ustedes documenten en su propio README).
