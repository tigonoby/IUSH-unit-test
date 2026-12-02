// Grupo 2 · Pruebas de integración del flujo de reserva – Defectos, concurrencia y vacíos del flujo.
//
// Estas pruebas están escritas contra la ESPECIFICACIÓN (enunciado, pág. 3), no contra el código.
// Las que tienen [DEF-xx] en el nombre detectan un defecto y por eso quedan en ROJO con el código
// actual: no corregimos src/ (el enunciado pide documentar y proponer la corrección).
// El detalle de cada defecto está en docs/defectos.md y la corrección propuesta en
// docs/propuesta-correccion.patch.
//
// Componentes reales: Express, JWT, ReservaService, AsientosRepo, ReservasRepo, calcularTarifa y
// PostgreSQL. Simulados: la pasarela de pagos (nock, a nivel HTTP) y el Notificador (espía).
import { execFile } from 'node:child_process';
import path from 'node:path';
import nock from 'nock';
import {
  Contexto,
  asientoEnBd,
  crearContexto,
  crearViaje,
  limpiarBase,
  limpiarNock,
  prepararNock,
  reservar,
  reservasEnBd,
  simularPasarela,
  token,
  URL_BD_PRUEBAS,
} from './soporte/entorno';

// Usuarios de los datos semilla (db/init/02-datos.sql). Todos tienen la clave Clave123*.
const USUARIO_A = 'regular@rutasegura.test';
const USUARIO_B = 'frecuente@rutasegura.test';
const USUARIO_C = 'estudiante@rutasegura.test';
// Tarjetas distintas para que la pasarela simulada responda diferente a cada usuario (CD-02).
const TARJETA_A = '4111111111111111';
const TARJETA_B = '4000000000000002';

const ACTIVAS = ['PENDIENTE', 'CONFIRMADA', 'EN_VERIFICACION'];

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Flujo de reserva – defectos y concurrencia (Grupo 2)', () => {
  let ctx: Contexto;

  beforeAll(() => {
    prepararNock();
    ctx = crearContexto();
  });

  afterAll(async () => {
    limpiarNock();
    nock.enableNetConnect();
    await ctx.pool.end();
  });

  beforeEach(async () => {
    await limpiarBase(ctx.pool);
    ctx.notificador.reiniciar();
  });

  afterEach(() => {
    limpiarNock();
    jest.restoreAllMocks();
  });

  // ------------------------------------------------------------------------------------------
  // CD-01 · Concurrencia con dos pagos aprobados
  // ------------------------------------------------------------------------------------------
  test('CD-01 [DEF-01] dos usuarios reservan el mismo asiento a la vez con pago aprobado: debe haber un 201 y un 409, una sola reserva activa y un solo cobro (hoy se venden dos veces)', async () => {
    const viajeId = await crearViaje(ctx.pool);
    // La pasarela tarda 300 ms en aprobar: así las dos solicitudes se solapan seguro.
    const { cobros } = simularPasarela('aprobado', { veces: 2, retrasoMs: 300 });
    const [tkA, tkB] = await Promise.all([token(ctx.app, USUARIO_A), token(ctx.app, USUARIO_B)]);

    const [rA, rB] = await Promise.all([
      reservar(ctx.app, tkA, { viajeId, asiento: 7, tarjeta: TARJETA_A }),
      reservar(ctx.app, tkB, { viajeId, asiento: 7, tarjeta: TARJETA_A }),
    ]);

    const reservas = await reservasEnBd(ctx.pool, viajeId, 7);
    const asiento = await asientoEnBd(ctx.pool, viajeId, 7);
    const resumen = {
      codigosHttp: [rA.status, rB.status].sort(),
      respuestasConfirmadas: [rA.body.estado, rB.body.estado].filter((e) => e === 'CONFIRMADA').length,
      reservasActivasEnBd: reservas.filter((r) => ACTIVAS.includes(r.estado)).length,
      cobrosRecibidosPorLaPasarela: cobros.length,
      estadoAsiento: asiento.estado,
    };
    expect(resumen).toEqual({
      codigosHttp: [201, 409],
      respuestasConfirmadas: 1,
      reservasActivasEnBd: 1,
      cobrosRecibidosPorLaPasarela: 1,
      estadoAsiento: 'VENDIDO',
    });
  });

  // ------------------------------------------------------------------------------------------
  // CD-02 · Concurrencia mixta: A aprobado (entra primero) y B rechazado
  // ------------------------------------------------------------------------------------------
  test('CD-02 [DEF-02] A paga aprobado y B (50 ms después) es rechazado en el mismo asiento: si hay reserva CONFIRMADA el asiento debe quedar VENDIDO (hoy el rechazo de B lo deja LIBRE y otro usuario lo vuelve a comprar)', async () => {
    const viajeId = await crearViaje(ctx.pool);
    simularPasarela('aprobado', { retrasoMs: 300, cuandoTarjeta: TARJETA_A });
    simularPasarela('rechazado', { cuandoTarjeta: TARJETA_B });
    const [tkA, tkB, tkC] = await Promise.all([
      token(ctx.app, USUARIO_A), token(ctx.app, USUARIO_B), token(ctx.app, USUARIO_C),
    ]);

    // .then() dispara la solicitud de inmediato; B arranca ~50 ms después que A.
    const pA = reservar(ctx.app, tkA, { viajeId, asiento: 12, tarjeta: TARJETA_A }).then((r) => r);
    await esperar(50);
    const pB = reservar(ctx.app, tkB, { viajeId, asiento: 12, tarjeta: TARJETA_B }).then((r) => r);
    const [rA, rB] = await Promise.all([pA, pB]);

    const asientoTrasLaCarrera = await asientoEnBd(ctx.pool, viajeId, 12);

    // Consecuencia práctica: un tercer usuario intenta comprar ese mismo asiento con pago aprobado.
    const { cobros: cobrosC } = simularPasarela('aprobado');
    const rC = await reservar(ctx.app, tkC, { viajeId, asiento: 12, tarjeta: TARJETA_A });

    const reservas = await reservasEnBd(ctx.pool, viajeId, 12);
    const resumen = {
      respuestaA: `${rA.status} ${rA.body.estado ?? rA.body.error}`,
      bNoQuedaConfirmada: rB.body.estado !== 'CONFIRMADA',
      asientoTrasLaCarrera: asientoTrasLaCarrera.estado,
      reservasConfirmadasEnBd: reservas.filter((r) => r.estado === 'CONFIRMADA').length,
      codigoTercerUsuario: rC.status,
      cobrosAlTercerUsuario: cobrosC.length,
    };
    expect(resumen).toEqual({
      respuestaA: '201 CONFIRMADA',
      bNoQuedaConfirmada: true,
      asientoTrasLaCarrera: 'VENDIDO', // invariante: reserva CONFIRMADA => asiento VENDIDO
      reservasConfirmadasEnBd: 1,
      codigoTercerUsuario: 409,
      cobrosAlTercerUsuario: 0,
    });
  });

  // ------------------------------------------------------------------------------------------
  // CD-03 · Pago aprobado pero el notificador falla (pregunta 2: decidimos NO revertir)
  // ------------------------------------------------------------------------------------------
  describe('CD-03 pago aprobado y el notificador falla', () => {
    beforeEach(() => {
      // El manejador de errores de Express imprime la excepción; la silenciamos para que la salida sea legible.
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    test('CD-03a la reserva NO se revierte: en BD queda CONFIRMADA y el asiento VENDIDO', async () => {
      const viajeId = await crearViaje(ctx.pool);
      simularPasarela('aprobado');
      ctx.notificador.fallar = true;
      const tk = await token(ctx.app, USUARIO_A);

      await reservar(ctx.app, tk, { viajeId, asiento: 3, tarjeta: TARJETA_A });

      const reservas = await reservasEnBd(ctx.pool, viajeId, 3);
      const asiento = await asientoEnBd(ctx.pool, viajeId, 3);
      expect(reservas.map((r) => r.estado)).toEqual(['CONFIRMADA']);
      expect(asiento.estado).toBe('VENDIDO');
      expect(asiento.bloqueado_hasta).toBeNull();
    });

    test('CD-03b [DEF-03] si el correo falla la API debe responder 201 CONFIRMADA (hoy responde 500 y el cliente cree que la compra falló aunque ya se cobró)', async () => {
      const viajeId = await crearViaje(ctx.pool);
      simularPasarela('aprobado');
      ctx.notificador.fallar = true;
      const tk = await token(ctx.app, USUARIO_A);

      const r = await reservar(ctx.app, tk, { viajeId, asiento: 4, tarjeta: TARJETA_A });

      expect({ status: r.status, estado: r.body.estado ?? r.body.error })
        .toEqual({ status: 201, estado: 'CONFIRMADA' });
    });
  });

  // ------------------------------------------------------------------------------------------
  // CD-04 · Viaje PROGRAMADO cuya salida ya pasó
  // ------------------------------------------------------------------------------------------
  describe('CD-04 reservar un viaje PROGRAMADO que ya salió', () => {
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    test('CD-04a [DEF-04] debe rechazarse con un error de negocio 4xx (hoy calcularTarifa lanza un Error genérico y la API responde 500 "Error interno")', async () => {
      const viajeId = await crearViaje(ctx.pool, { salida: '-1 hour' });
      simularPasarela('aprobado');
      const tk = await token(ctx.app, USUARIO_A);

      const r = await reservar(ctx.app, tk, { viajeId, asiento: 5, tarjeta: TARJETA_A });

      // El enunciado no fija el código exacto (ambigüedad A-02): aceptamos cualquier 4xx.
      expect({
        status: r.status,
        es4xx: r.status >= 400 && r.status < 500,
        error: r.body.error,
      }).toEqual({
        status: r.status,
        es4xx: true,
        error: expect.not.stringMatching(/^Error interno$/),
      });
    });

    test('CD-04b no deja nada en BD: sin reserva, asiento LIBRE y sin cobro', async () => {
      const viajeId = await crearViaje(ctx.pool, { salida: '-1 hour' });
      const { cobros } = simularPasarela('aprobado');
      const tk = await token(ctx.app, USUARIO_A);

      await reservar(ctx.app, tk, { viajeId, asiento: 5, tarjeta: TARJETA_A });

      expect(await reservasEnBd(ctx.pool, viajeId, 5)).toEqual([]);
      expect(await asientoEnBd(ctx.pool, viajeId, 5)).toEqual({ estado: 'LIBRE', bloqueado_hasta: null });
      expect(cobros).toHaveLength(0);
    });
  });

  // ------------------------------------------------------------------------------------------
  // CD-05 · Zona horaria del proceso que corre la API
  // ------------------------------------------------------------------------------------------
  // Dentro de Jest NO sirve hacer process.env.TZ = 'UTC': Jest le entrega a cada archivo de
  // pruebas una COPIA de process.env (un Proxy), así que Node nunca se entera del cambio y la zona
  // sigue igual (lo comprobamos: getTimezoneOffset() no cambia). Fuera de Jest sí cambia en caliente.
  // Por eso cada reserva de este caso se hace en un proceso hijo de Node que arranca con la variable
  // TZ ya puesta (igual que el contenedor de la API, que corre en UTC). El hijo usa el mismo arnés
  // (app real + nock + BD de pruebas).
  describe('CD-05 zona horaria', () => {
    const RAIZ = path.resolve(__dirname, '..', '..');
    const TSX_CLI = path.join(RAIZ, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const ENTORNO = path.join(__dirname, 'soporte', 'entorno.ts');
    const SCRIPT_HIJO = `
      const e = require(process.env.RUTA_ENTORNO);
      (async () => {
        e.prepararNock();
        const ctx = e.crearContexto(2);
        try {
          e.simularPasarela('aprobado');
          const tk = await e.token(ctx.app, process.env.EMAIL_USUARIO);
          const r = await e.reservar(ctx.app, tk, {
            viajeId: Number(process.env.VIAJE_ID), asiento: Number(process.env.ASIENTO), tarjeta: '4111111111111111',
          });
          console.log('##RESULTADO##' + JSON.stringify({
            zona: Intl.DateTimeFormat().resolvedOptions().timeZone, status: r.status, body: r.body,
          }));
        } finally {
          e.limpiarNock();
          await ctx.pool.end();
        }
      })().catch((err) => { console.error(err); process.exit(1); });
    `;

    interface ResultadoHijo { zona: string; status: number; body: { estado?: string; valor?: number; error?: string } }

    function reservarEnZona(tz: string, viajeId: number, asiento: number): Promise<ResultadoHijo> {
      return new Promise((resolve, reject) => {
        execFile(process.execPath, [TSX_CLI, '-e', SCRIPT_HIJO], {
          cwd: RAIZ,
          env: {
            ...process.env, TZ: tz, TEST_DATABASE_URL: URL_BD_PRUEBAS, RUTA_ENTORNO: ENTORNO,
            EMAIL_USUARIO: USUARIO_A, VIAJE_ID: String(viajeId), ASIENTO: String(asiento),
          },
          timeout: 30000,
        }, (err, stdout, stderr) => {
          const linea = stdout.split(/\r?\n/).find((l) => l.startsWith('##RESULTADO##'));
          if (!linea) { reject(new Error(`El proceso hijo (${tz}) no devolvió resultado: ${err?.message}\n${stderr}`)); return; }
          resolve(JSON.parse(linea.slice('##RESULTADO##'.length)));
        });
      });
    }

    /** Próximo jueves (de 1 a 7 días después de hoy, contando en hora de Colombia) a las 21:00 -05. */
    function proximoJueves21Colombia(): string {
      const hoyCol = new Date(Date.now() - 5 * 3600000); // Colombia es UTC-5 todo el año (sin horario de verano)
      const faltan = ((4 - hoyCol.getUTCDay() + 7) % 7) || 7;
      const jueves = new Date(Date.UTC(hoyCol.getUTCFullYear(), hoyCol.getUTCMonth(), hoyCol.getUTCDate() + faltan));
      return `${jueves.toISOString().slice(0, 10)} 21:00:00-05`;
    }

    test('CD-05 [DEF-05] viaje un jueves 21:00 hora Colombia: el valor debe ser igual con la API en America/Bogota y en UTC, sin recargo (hoy en UTC getDay() da viernes y cobra +20 %)', async () => {
      const salida = proximoJueves21Colombia();
      const viajeId = await crearViaje(ctx.pool, { salida, absoluta: true });
      const base = (await ctx.pool.query(
        'SELECT r.tarifa_base FROM viajes v JOIN rutas r ON r.id = v.ruta_id WHERE v.id = $1', [viajeId],
      )).rows[0].tarifa_base as number;

      const enBogota = await reservarEnZona('America/Bogota', viajeId, 21);
      const enUtc = await reservarEnZona('UTC', viajeId, 22);

      const valoresEnBd = await ctx.pool.query(
        'SELECT asiento, valor FROM reservas WHERE viaje_id = $1 ORDER BY asiento', [viajeId],
      );
      const resumen = {
        salida,
        zonas: [enBogota.zona, enUtc.zona],
        respuestas: [`${enBogota.status} ${enBogota.body.estado}`, `${enUtc.status} ${enUtc.body.estado}`],
        // Usuario REGULAR, jueves, menos de 15 días: el valor esperado es la tarifa base, sin recargo.
        valorBogota: enBogota.body.valor,
        valorUtc: enUtc.body.valor,
        valoresEnBd: valoresEnBd.rows.map((f) => f.valor),
      };
      expect(resumen).toEqual({
        salida,
        zonas: ['America/Bogota', 'UTC'],
        respuestas: ['201 CONFIRMADA', '201 CONFIRMADA'],
        valorBogota: base,
        valorUtc: base,
        valoresEnBd: [base, base],
      });
    }, 60000);
  });

  // ------------------------------------------------------------------------------------------
  // CD-06 · Vacío del flujo (pregunta 3): EN_VERIFICACION con el bloqueo ya vencido
  // ------------------------------------------------------------------------------------------
  describe('CD-06 vacío del flujo: EN_VERIFICACION cuando vence el bloqueo de 10 min', () => {
    test('CD-06 (caracterización) tras el timeout de la pasarela y con el bloqueo vencido, el asiento sigue BLOQUEADO, la reserva sigue EN_VERIFICACION y un tercer usuario recibe 409', async () => {
      const viajeId = await crearViaje(ctx.pool);
      simularPasarela('timeout');
      const [tkA, tkC] = await Promise.all([token(ctx.app, USUARIO_A), token(ctx.app, USUARIO_C)]);

      const rA = await reservar(ctx.app, tkA, { viajeId, asiento: 30, tarjeta: TARJETA_A });
      expect(rA.status).toBe(201);
      expect(rA.body.estado).toBe('EN_VERIFICACION');

      // Simulamos que ya pasaron los 10 minutos del bloqueo.
      await ctx.pool.query(
        `UPDATE asientos SET bloqueado_hasta = now() - interval '1 minute' WHERE viaje_id = $1 AND numero = $2`,
        [viajeId, 30],
      );

      const { cobros } = simularPasarela('aprobado');
      const rC = await reservar(ctx.app, tkC, { viajeId, asiento: 30, tarjeta: TARJETA_A });

      const asiento = await asientoEnBd(ctx.pool, viajeId, 30);
      const reservas = await reservasEnBd(ctx.pool, viajeId, 30);
      expect(rC.status).toBe(409);
      expect(cobros).toHaveLength(0);
      expect(asiento.estado).toBe('BLOQUEADO');
      expect(asiento.bloqueado_hasta!.getTime()).toBeLessThan(Date.now());
      expect(reservas.map((r) => r.estado)).toEqual(['EN_VERIFICACION']);
    });

    test('CD-06 (caracterización, ambigüedad A-01) un error 500 de la pasarela se trata igual que un timeout: reserva EN_VERIFICACION y asiento BLOQUEADO', async () => {
      const viajeId = await crearViaje(ctx.pool);
      simularPasarela('error500');
      const tk = await token(ctx.app, USUARIO_A);

      const r = await reservar(ctx.app, tk, { viajeId, asiento: 31, tarjeta: TARJETA_A });

      expect({ status: r.status, estado: r.body.estado }).toEqual({ status: 201, estado: 'EN_VERIFICACION' });
      expect((await asientoEnBd(ctx.pool, viajeId, 31)).estado).toBe('BLOQUEADO');
      expect((await reservasEnBd(ctx.pool, viajeId, 31)).map((x) => x.estado)).toEqual(['EN_VERIFICACION']);
    });

    // Cómo probaríamos la corrección del vacío (pregunta 3): el sistema no tiene hoy un proceso de
    // conciliación, así que esta prueba no se puede escribir todavía. Cuando exista, el caso sería:
    // al vencer el bloqueo de una reserva EN_VERIFICACION, el proceso consulta la pasarela por reservaId
    // y deja la reserva CONFIRMADA con el asiento VENDIDO, o RECHAZADA con el asiento LIBRE; nunca un
    // asiento BLOQUEADO con bloqueado_hasta vencido.
  });
});
