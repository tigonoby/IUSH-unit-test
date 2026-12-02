// Pruebas de integración del flujo funcional de reserva (Grupo 2).
//
// Componentes reales: Express + JWT + ReservaService + AsientosRepo + ReservasRepo + tarifas + PostgreSQL
// (rutasegura_test) + cliente HttpPagoGateway. Simulados: la pasarela (nock a nivel HTTP) y el Notificador (espía).
//
// En cada caso revisamos la respuesta HTTP y, sobre todo, cómo quedaron las tablas `reservas` y `asientos`,
// porque los defectos del enunciado (asientos vendidos sin reserva, reservas colgadas) solo se ven en la BD.
import request from 'supertest';
import nock from 'nock';
import {
  asientoEnBd, contarReservas, crearContexto, crearViaje, idUsuario, limpiarBase, limpiarNock, ModoPasarela,
  prepararNock, reservar, reservasEnBd, simularPasarela, TARJETA, token,
} from './soporte/entorno';

const { pool, app, notificador } = crearContexto();

const REGULAR = 'regular@rutasegura.test';
const ESTUDIANTE = 'estudiante@rutasegura.test';
const OPERADOR = 'operador@rutasegura.test';

// Margen por si la máquina está lenta; el caso timeout no debería tardar 5 s reales (nock dispara el timeout al instante).
jest.setTimeout(20000);

/** Segundos que le faltan al bloqueo, medidos con el reloj de PostgreSQL para no depender del reloj del equipo. */
async function segundosRestantesBloqueo(viajeId: number, numero: number): Promise<number | null> {
  const r = await pool.query(
    `SELECT extract(epoch FROM bloqueado_hasta - now())::float AS seg
     FROM asientos WHERE viaje_id = $1 AND numero = $2`,
    [viajeId, numero],
  );
  return r.rows[0].seg;
}

beforeAll(() => prepararNock());

beforeEach(async () => {
  await limpiarBase(pool);
  notificador.reiniciar();
});

afterEach(() => limpiarNock());

afterAll(async () => {
  nock.enableNetConnect();
  await pool.end();
});

describe('Flujo de reserva: los 4 comportamientos de la pasarela', () => {
  // A-01 (ambigüedad): el enunciado solo define "sin respuesta en 5 s -> EN_VERIFICACION".
  // No dice qué hacer con un error 500; el código lo trata igual que el timeout y aquí fijamos ese comportamiento.
  test.each<[string, ModoPasarela, string, string]>([
    ['CI-01', 'aprobado', 'CONFIRMADA', 'VENDIDO'],
    ['CI-02', 'rechazado', 'RECHAZADA', 'LIBRE'],
    ['CI-03', 'timeout', 'EN_VERIFICACION', 'BLOQUEADO'],
    ['CI-04 (A-01, no especificado)', 'error500', 'EN_VERIFICACION', 'BLOQUEADO'],
  ])('%s · pago %s → reserva %s y asiento %s en BD', async (_id, modo, estadoReserva, estadoAsiento) => {
    const viajeId = await crearViaje(pool);
    const { scope, cobros } = simularPasarela(modo);
    const tk = await token(app, REGULAR);

    const r = await reservar(app, tk, { viajeId, asiento: 7, tarjeta: TARJETA });

    expect(r.status).toBe(201);
    expect(r.body.estado).toBe(estadoReserva);

    // Estado final en la tabla reservas: una sola fila, sin quedarse en PENDIENTE.
    const filas = await reservasEnBd(pool, viajeId, 7);
    expect(filas).toHaveLength(1);
    expect(filas[0].id).toBe(r.body.reservaId);
    expect(filas[0].estado).toBe(estadoReserva);
    expect(filas[0].usuario_id).toBe(await idUsuario(pool, REGULAR));
    expect(await contarReservas(pool)).toBe(1);

    // Estado final del asiento y su vigencia de bloqueo.
    const asiento = await asientoEnBd(pool, viajeId, 7);
    expect(asiento.estado).toBe(estadoAsiento);
    if (estadoAsiento === 'BLOQUEADO') {
      const seg = await segundosRestantesBloqueo(viajeId, 7);
      // Debe seguir con ~10 min de vigencia (tolerancia de 30 s).
      expect(seg).toBeGreaterThan(570);
      expect(seg).toBeLessThanOrEqual(600);
    } else {
      expect(asiento.bloqueado_hasta).toBeNull();
    }

    // La pasarela recibió exactamente un cobro y con los mismos datos que quedaron en BD.
    expect(scope.isDone()).toBe(true);
    expect(cobros).toHaveLength(1);
    expect(cobros[0].reservaId).toBe(filas[0].id);
    expect(cobros[0].valor).toBe(filas[0].valor);
    expect(cobros[0].tarjeta).toBe(TARJETA);
    // No afirmamos la tarifa exacta (depende del día); solo que respuesta, BD y cobro coinciden.
    expect(r.body.valor).toBe(filas[0].valor);
    expect(filas[0].valor).toBeGreaterThan(0);

    // Solo se notifica cuando la compra queda confirmada.
    expect(notificador.enviados).toEqual(estadoReserva === 'CONFIRMADA' ? [r.body.reservaId] : []);
  });
});

describe('Flujo de reserva: asiento no disponible', () => {
  test('CI-05 · asiento ya VENDIDO por una compra previa → 409 y sin segundo cobro', async () => {
    const viajeId = await crearViaje(pool);
    // Dejamos la pasarela lista para 2 cobros: si el sistema intentara cobrar otra vez, lo veríamos en `cobros`.
    const { cobros } = simularPasarela('aprobado', { veces: 2 });
    const previa = await reservar(app, await token(app, REGULAR), { viajeId, asiento: 12, tarjeta: TARJETA });
    expect(previa.status).toBe(201);
    expect(previa.body.estado).toBe('CONFIRMADA');

    const r = await reservar(app, await token(app, ESTUDIANTE), { viajeId, asiento: 12, tarjeta: TARJETA });

    expect(r.status).toBe(409);
    const filas = await reservasEnBd(pool, viajeId, 12);
    expect(filas).toHaveLength(1);
    expect(filas[0].id).toBe(previa.body.reservaId);
    expect(filas[0].estado).toBe('CONFIRMADA');
    expect(await contarReservas(pool)).toBe(1);
    expect(await asientoEnBd(pool, viajeId, 12)).toEqual({ estado: 'VENDIDO', bloqueado_hasta: null });
    expect(cobros).toHaveLength(1);
    expect(notificador.enviados).toEqual([previa.body.reservaId]);
  });

  test('CI-06 · asiento BLOQUEADO por una reserva EN_VERIFICACION → 409 y sin reserva nueva', async () => {
    const viajeId = await crearViaje(pool);
    simularPasarela('timeout');
    const previa = await reservar(app, await token(app, REGULAR), { viajeId, asiento: 3, tarjeta: TARJETA });
    expect(previa.body.estado).toBe('EN_VERIFICACION');
    const bloqueoAntes = (await asientoEnBd(pool, viajeId, 3)).bloqueado_hasta;

    const { cobros } = simularPasarela('aprobado');
    const r = await reservar(app, await token(app, ESTUDIANTE), { viajeId, asiento: 3, tarjeta: TARJETA });

    expect(r.status).toBe(409);
    const filas = await reservasEnBd(pool, viajeId, 3);
    expect(filas).toHaveLength(1);
    expect(filas[0].estado).toBe('EN_VERIFICACION');
    // El segundo intento no debe tocar el bloqueo existente ni cobrar.
    const asiento = await asientoEnBd(pool, viajeId, 3);
    expect(asiento.estado).toBe('BLOQUEADO');
    expect(asiento.bloqueado_hasta).toEqual(bloqueoAntes);
    expect(cobros).toHaveLength(0);
    expect(notificador.enviados).toEqual([]);
  });

  test.each([0, 41])('CI-09 · asiento %i no existe en el viaje → 409 y 0 reservas', async (numero) => {
    const viajeId = await crearViaje(pool);
    const { cobros } = simularPasarela('aprobado');

    const r = await reservar(app, await token(app, REGULAR), { viajeId, asiento: numero, tarjeta: TARJETA });

    expect(r.status).toBe(409);
    expect(await contarReservas(pool)).toBe(0);
    expect(await asientoEnBd(pool, viajeId, numero)).toBeUndefined();
    expect(cobros).toHaveLength(0);
  });
});

describe('Flujo de reserva: viaje no reservable', () => {
  test('CI-07 · viaje inexistente → 404, 0 reservas y sin cobro', async () => {
    const r0 = await pool.query('SELECT coalesce(max(id), 0) + 1000 AS id FROM viajes');
    const viajeId: number = r0.rows[0].id;
    const { cobros } = simularPasarela('aprobado');

    const r = await reservar(app, await token(app, REGULAR), { viajeId, asiento: 1, tarjeta: TARJETA });

    expect(r.status).toBe(404);
    expect(await contarReservas(pool)).toBe(0);
    expect(cobros).toHaveLength(0);
    expect(notificador.enviados).toEqual([]);
  });

  test('CI-08 · viaje CANCELADO → 404, asiento intacto y 0 reservas', async () => {
    const viajeId = await crearViaje(pool, { estado: 'CANCELADO' });
    const { cobros } = simularPasarela('aprobado');

    const r = await reservar(app, await token(app, REGULAR), { viajeId, asiento: 5, tarjeta: TARJETA });

    expect(r.status).toBe(404);
    expect(await asientoEnBd(pool, viajeId, 5)).toEqual({ estado: 'LIBRE', bloqueado_hasta: null });
    expect(await contarReservas(pool)).toBe(0);
    expect(cobros).toHaveLength(0);
  });
});

describe('Flujo de reserva: reutilización del asiento liberado', () => {
  test('CI-10 · asiento liberado por pago rechazado lo compra otro usuario → 1 RECHAZADA + 1 CONFIRMADA', async () => {
    const viajeId = await crearViaje(pool);

    const rechazo = simularPasarela('rechazado');
    const primera = await reservar(app, await token(app, REGULAR), { viajeId, asiento: 20, tarjeta: TARJETA });
    expect(primera.status).toBe(201);
    expect(primera.body.estado).toBe('RECHAZADA');
    expect(await asientoEnBd(pool, viajeId, 20)).toEqual({ estado: 'LIBRE', bloqueado_hasta: null });

    const aprobacion = simularPasarela('aprobado');
    const segunda = await reservar(app, await token(app, ESTUDIANTE), { viajeId, asiento: 20, tarjeta: TARJETA });

    expect(segunda.status).toBe(201);
    expect(segunda.body.estado).toBe('CONFIRMADA');
    const filas = await reservasEnBd(pool, viajeId, 20);
    expect(filas.map((f) => [f.id, f.estado, f.usuario_id])).toEqual([
      [primera.body.reservaId, 'RECHAZADA', await idUsuario(pool, REGULAR)],
      [segunda.body.reservaId, 'CONFIRMADA', await idUsuario(pool, ESTUDIANTE)],
    ]);
    expect(await asientoEnBd(pool, viajeId, 20)).toEqual({ estado: 'VENDIDO', bloqueado_hasta: null });
    // Cada intento generó su propio cobro, ligado a su propia reserva.
    expect(rechazo.cobros.map((c) => c.reservaId)).toEqual([primera.body.reservaId]);
    expect(aprobacion.cobros.map((c) => c.reservaId)).toEqual([segunda.body.reservaId]);
    expect(notificador.enviados).toEqual([segunda.body.reservaId]);
  });
});

describe('Flujo de reserva: validaciones de entrada', () => {
  test.each<[string, Record<string, string>]>([
    ['sin cabecera Authorization', {}],
    ['con token inválido', { Authorization: 'Bearer token-que-no-es-jwt' }],
    ['con esquema distinto a Bearer', { Authorization: 'Basic abc' }],
  ])('CI-11 · %s → 401, BD sin cambios y sin cobro', async (_caso, cabeceras) => {
    const viajeId = await crearViaje(pool);
    const { cobros } = simularPasarela('aprobado');

    const r = await request(app).post('/reservas').set(cabeceras).send({ viajeId, asiento: 1, tarjeta: TARJETA });

    expect(r.status).toBe(401);
    expect(await contarReservas(pool)).toBe(0);
    expect(await asientoEnBd(pool, viajeId, 1)).toEqual({ estado: 'LIBRE', bloqueado_hasta: null });
    expect(cobros).toHaveLength(0);
  });

  test.each<[string, (viajeId: number) => Record<string, unknown>]>([
    ['cuerpo vacío', () => ({})],
    ['viajeId como texto', (v) => ({ viajeId: String(v), asiento: 1, tarjeta: TARJETA })],
    ['asiento decimal', (v) => ({ viajeId: v, asiento: 1.5, tarjeta: TARJETA })],
    ['sin tarjeta', (v) => ({ viajeId: v, asiento: 1 })],
    ['tarjeta numérica', (v) => ({ viajeId: v, asiento: 1, tarjeta: 4111111111111111 })],
  ])('CI-11 · %s → 400, BD sin cambios y sin cobro', async (_caso, cuerpo) => {
    const viajeId = await crearViaje(pool);
    const { cobros } = simularPasarela('aprobado');

    const r = await reservar(app, await token(app, REGULAR), cuerpo(viajeId));

    expect(r.status).toBe(400);
    expect(await contarReservas(pool)).toBe(0);
    expect(await asientoEnBd(pool, viajeId, 1)).toEqual({ estado: 'LIBRE', bloqueado_hasta: null });
    expect(cobros).toHaveLength(0);
  });
});

describe('Flujo de reserva: consulta de la reserva persistida', () => {
  test('CI-12 · GET /reservas/:id devuelve lo que quedó en BD; otro cliente recibe 403', async () => {
    const viajeId = await crearViaje(pool);
    simularPasarela('aprobado');
    const tkDueno = await token(app, REGULAR);
    const creada = await reservar(app, tkDueno, { viajeId, asiento: 9, tarjeta: TARJETA });
    expect(creada.status).toBe(201);

    const [fila] = await reservasEnBd(pool, viajeId, 9);
    const propia = await request(app).get(`/reservas/${creada.body.reservaId}`).set('Authorization', `Bearer ${tkDueno}`);
    expect(propia.status).toBe(200);
    expect(propia.body).toMatchObject({
      id: fila.id, usuarioId: fila.usuario_id, viajeId, asiento: 9, valor: fila.valor, estado: fila.estado,
    });
    expect(propia.body.estado).toBe('CONFIRMADA');

    const ajena = await request(app).get(`/reservas/${creada.body.reservaId}`)
      .set('Authorization', `Bearer ${await token(app, ESTUDIANTE)}`);
    expect(ajena.status).toBe(403);

    // El operador sí puede consultarla (regla de rutas/reservas.ts).
    const operador = await request(app).get(`/reservas/${creada.body.reservaId}`)
      .set('Authorization', `Bearer ${await token(app, OPERADOR)}`);
    expect(operador.status).toBe(200);
    expect(operador.body.id).toBe(fila.id);

    // La consulta no modifica nada.
    expect(await reservasEnBd(pool, viajeId, 9)).toEqual([fila]);
  });

  test('CI-12 · GET /reservas/:id de una reserva EN_VERIFICACION refleja ese estado de la BD', async () => {
    const viajeId = await crearViaje(pool);
    simularPasarela('timeout');
    const tk = await token(app, REGULAR);
    const creada = await reservar(app, tk, { viajeId, asiento: 30, tarjeta: TARJETA });

    const [fila] = await reservasEnBd(pool, viajeId, 30);
    const r = await request(app).get(`/reservas/${creada.body.reservaId}`).set('Authorization', `Bearer ${tk}`);

    expect(r.status).toBe(200);
    expect(fila.estado).toBe('EN_VERIFICACION');
    expect(r.body.estado).toBe(fila.estado);
  });
});
