// Arnés común de las pruebas de integración del flujo de reserva (Grupo 2).
//
// Qué es real y qué se simula:
//   REAL      -> Express (crearApp), autenticación JWT, ReservaService, AsientosRepo, ReservasRepo,
//                calcularTarifa/calcularEdad, PostgreSQL (base rutasegura_test) y el cliente HTTP
//                HttpPagoGateway (node:http).
//   SIMULADO  -> La pasarela de pagos, interceptada a nivel HTTP con nock (http://pasarela.test),
//                y el Notificador (doble de prueba en memoria que registra las llamadas).
import nock from 'nock';
import { Pool } from 'pg';
import request from 'supertest';
import { Express } from 'express';
import { crearApp } from '../../../src/app';
import { crearPool } from '../../../src/db';
import { HttpPagoGateway } from '../../../src/integraciones/pagoGateway';
import { HttpPasarelaReembolsos } from '../../../src/integraciones/pasarelaReembolsos';
import { Notificador } from '../../../src/integraciones/notificador';

/** Se usa 127.0.0.1 y no localhost: en Windows con WSL, [::1]:5432 puede estar ocupado por wslrelay. */
export const URL_BD_PRUEBAS =
  process.env.TEST_DATABASE_URL ?? 'postgres://ruta:ruta@127.0.0.1:5432/rutasegura_test';
export const URL_PASARELA = 'http://pasarela.test';
/** Mismo valor que exige el enunciado: sin respuesta en 5 s -> EN_VERIFICACION. */
export const TIMEOUT_PAGO_MS = 5000;
export const JWT_SECRETO = 'pruebas-grupo2';
export const CLAVE = 'Clave123*';
export const TARJETA = '4111111111111111';

/** Notificador falso: guarda las llamadas y se puede configurar para que falle. */
export class NotificadorEspia implements Notificador {
  enviados: string[] = [];
  fallar = false;
  async enviarConfirmacion(reservaId: string): Promise<void> {
    if (this.fallar) throw new Error('Servidor de correo no disponible');
    this.enviados.push(reservaId);
  }
  reiniciar(): void { this.enviados = []; this.fallar = false; }
}

export interface Contexto { pool: Pool; app: Express; notificador: NotificadorEspia; }

/** Arma la aplicación real con la pasarela apuntando al host interceptado por nock. */
export function crearContexto(poolMax = 10): Contexto {
  const pool = crearPool(URL_BD_PRUEBAS, poolMax);
  const notificador = new NotificadorEspia();
  const app = crearApp({
    pool,
    pagos: new HttpPagoGateway(URL_PASARELA, TIMEOUT_PAGO_MS),
    reembolsos: new HttpPasarelaReembolsos(URL_PASARELA, TIMEOUT_PAGO_MS),
    notificador,
    jwtSecret: JWT_SECRETO,
  });
  return { pool, app, notificador };
}

/** Bloquea cualquier salida a red que no sea local (pg usa TCP directo; supertest usa 127.0.0.1). */
export function prepararNock(): void {
  nock.disableNetConnect();
  nock.enableNetConnect(/(127\.0\.0\.1|localhost)/);
}

export function limpiarNock(): void {
  nock.abortPendingRequests();
  nock.cleanAll();
}

// ----------------------------------------------------------------------------------------------
// Aislamiento: cada prueba arranca con la base en el mismo estado conocido.
// Las transacciones revertidas no sirven aquí porque ReservaService abre su propia transacción
// con pool.connect(); por eso se usa truncado + restauración de asientos y viajes.
// ----------------------------------------------------------------------------------------------
export async function limpiarBase(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE bonos, reembolsos, reservas RESTART IDENTITY CASCADE');
  await pool.query(`DELETE FROM asientos WHERE viaje_id IN (SELECT id FROM viajes WHERE bus LIKE 'PRUEBA-%')`);
  await pool.query(`DELETE FROM viajes WHERE bus LIKE 'PRUEBA-%'`);
  await pool.query(
    `UPDATE asientos SET estado = 'LIBRE', bloqueado_hasta = NULL
     WHERE estado <> 'LIBRE' OR bloqueado_hasta IS NOT NULL`,
  );
  await pool.query(`UPDATE viajes SET estado = 'PROGRAMADO' WHERE estado <> 'PROGRAMADO'`);
}

/**
 * Crea un viaje propio de la prueba (bus 'PRUEBA-…') con 40 asientos libres.
 * `salida` se expresa como intervalo SQL relativo a now(), por ejemplo '3 days' o '-1 hour',
 * o como timestamp absoluto con zona horaria, por ejemplo '2027-02-04 21:00:00-05'.
 */
export async function crearViaje(pool: Pool, opciones: {
  salida?: string; absoluta?: boolean; estado?: 'PROGRAMADO' | 'CANCELADO' | 'FINALIZADO'; rutaId?: number;
} = {}): Promise<number> {
  const salida = opciones.salida ?? '3 days';
  const expresion = opciones.absoluta ? '$1::timestamptz' : 'now() + $1::interval';
  const r = await pool.query(
    `INSERT INTO viajes (ruta_id, fecha_salida, bus, estado)
     VALUES ($2, ${expresion}, 'PRUEBA-' || substr(md5(random()::text), 1, 6), $3)
     RETURNING id`,
    [salida, opciones.rutaId ?? 1, opciones.estado ?? 'PROGRAMADO'],
  );
  const id: number = r.rows[0].id;
  await pool.query('INSERT INTO asientos (viaje_id, numero) SELECT $1, n FROM generate_series(1, 40) AS n', [id]);
  return id;
}

// ----------------------------------------------------------------------------------------------
// Pasarela simulada a nivel HTTP: cuatro comportamientos configurables.
// ----------------------------------------------------------------------------------------------
export type ModoPasarela = 'aprobado' | 'rechazado' | 'timeout' | 'error500';

export interface CobroRecibido { reservaId: string; valor: number; tarjeta: string; }

/**
 * Programa la respuesta de POST /pagos. `veces` permite atender varias solicitudes,
 * `retrasoMs` agrega latencia real (útil para forzar solapamiento en concurrencia) y
 * `cuandoTarjeta` restringe el comportamiento a una tarjeta concreta.
 */
export function simularPasarela(modo: ModoPasarela, opciones: {
  veces?: number; retrasoMs?: number; cuandoTarjeta?: string;
} = {}): { scope: nock.Scope; cobros: CobroRecibido[] } {
  const cobros: CobroRecibido[] = [];
  const filtro = (cuerpo: CobroRecibido) => {
    if (opciones.cuandoTarjeta && cuerpo.tarjeta !== opciones.cuandoTarjeta) return false;
    cobros.push(cuerpo);
    return true;
  };
  const interceptor = nock(URL_PASARELA).post('/pagos', filtro as unknown as nock.RequestBodyMatcher)
    .times(opciones.veces ?? 1);
  let scope: nock.Scope;
  switch (modo) {
    case 'aprobado':
      scope = interceptor.delay(opciones.retrasoMs ?? 0).reply(200, { resultado: 'APROBADO' });
      break;
    case 'rechazado':
      scope = interceptor.delay(opciones.retrasoMs ?? 0).reply(200, { resultado: 'RECHAZADO' });
      break;
    case 'error500':
      scope = interceptor.delay(opciones.retrasoMs ?? 0).reply(500, { error: 'Error interno de la pasarela' });
      break;
    case 'timeout':
      // La respuesta llegaría a los 8 s (como la tarjeta 4000000000000119 de la pasarela del docente).
      // El cliente real tiene timeout de 5 s; nock emite el evento 'timeout' del socket.
      scope = interceptor.delay(8000).reply(504, { error: 'timeout' });
      break;
  }
  return { scope, cobros };
}

// ----------------------------------------------------------------------------------------------
// Utilidades de API y de consulta del estado final en la base de datos.
// ----------------------------------------------------------------------------------------------
const cacheTokens = new Map<string, string>();

/** Inicia sesión por la API real (POST /auth/login) y devuelve el token. */
export async function token(app: Express, email = 'regular@rutasegura.test'): Promise<string> {
  const guardado = cacheTokens.get(email);
  if (guardado) return guardado;
  const r = await request(app).post('/auth/login').send({ email, clave: CLAVE });
  if (r.status !== 200) throw new Error(`No se pudo iniciar sesión con ${email}: ${r.status}`);
  cacheTokens.set(email, r.body.token);
  return r.body.token;
}

export function reservar(app: Express, tk: string, cuerpo: Record<string, unknown>) {
  return request(app).post('/reservas').set('Authorization', `Bearer ${tk}`).send(cuerpo);
}

export async function idUsuario(pool: Pool, email: string): Promise<number> {
  const r = await pool.query('SELECT id FROM usuarios WHERE email = $1', [email]);
  return r.rows[0].id;
}

export interface FilaAsiento { estado: string; bloqueado_hasta: Date | null; }

export async function asientoEnBd(pool: Pool, viajeId: number, numero: number): Promise<FilaAsiento> {
  const r = await pool.query(
    'SELECT estado, bloqueado_hasta FROM asientos WHERE viaje_id = $1 AND numero = $2',
    [viajeId, numero],
  );
  return r.rows[0];
}

export interface FilaReserva { id: string; usuario_id: number; estado: string; valor: number; }

export async function reservasEnBd(pool: Pool, viajeId: number, numero: number): Promise<FilaReserva[]> {
  const r = await pool.query(
    `SELECT id, usuario_id, estado, valor FROM reservas
     WHERE viaje_id = $1 AND asiento = $2 ORDER BY creada_en`,
    [viajeId, numero],
  );
  return r.rows;
}

export async function contarReservas(pool: Pool): Promise<number> {
  const r = await pool.query('SELECT count(*)::int AS n FROM reservas');
  return r.rows[0].n;
}
