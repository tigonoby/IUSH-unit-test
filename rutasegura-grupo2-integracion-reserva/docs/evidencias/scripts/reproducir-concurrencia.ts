// Reproduce CD-01 [DEF-01] FUERA de Jest y deja los datos en la base para poder consultarlos con psql.
// No modifica las pruebas: usa el mismo arnés (tests/integracion/soporte/entorno.ts) y el mismo patrón de CD-01:
// app real + PostgreSQL rutasegura_test + pasarela simulada con nock (aprueba 2 cobros con 300 ms de latencia).
//
// Uso (desde la raíz del repo, con Docker arriba):
//   npm run db:reset:test
//   npx tsx docs/evidencias/scripts/reproducir-concurrencia.ts
//   docker compose exec -T db psql -U ruta -d rutasegura_test -c "<consulta que imprime el script>"
//   npm run db:reset:test            # al terminar, para dejar la base limpia
import nock from 'nock';
import {
  crearContexto, crearViaje, limpiarBase, limpiarNock, prepararNock, reservar, simularPasarela, token, URL_BD_PRUEBAS,
} from '../../../tests/integracion/soporte/entorno';

const USUARIO_A = 'regular@rutasegura.test';
const USUARIO_B = 'frecuente@rutasegura.test';
const TARJETA = '4111111111111111';
const ASIENTO = 7;

async function main(): Promise<void> {
  prepararNock();
  const ctx = crearContexto();
  try {
    console.log(`Base: ${URL_BD_PRUEBAS.replace(/:[^:@]+@/, ':****@')}`);
    // Se limpia al EMPEZAR (no al final) para que el estado quede disponible para psql.
    await limpiarBase(ctx.pool);
    const viajeId = await crearViaje(ctx.pool);
    const { cobros } = simularPasarela('aprobado', { veces: 2, retrasoMs: 300 });
    const [tkA, tkB] = await Promise.all([token(ctx.app, USUARIO_A), token(ctx.app, USUARIO_B)]);

    console.log(`Viaje de prueba creado: id=${viajeId}; asiento=${ASIENTO}; pasarela simulada: aprobado x2, 300 ms`);
    console.log('Dos POST /reservas simultáneos (Promise.all), mismo viaje y mismo asiento...');
    const [rA, rB] = await Promise.all([
      reservar(ctx.app, tkA, { viajeId, asiento: ASIENTO, tarjeta: TARJETA }),
      reservar(ctx.app, tkB, { viajeId, asiento: ASIENTO, tarjeta: TARJETA }),
    ]);
    console.log(`Usuario A (${USUARIO_A}): HTTP ${rA.status} ${JSON.stringify(rA.body)}`);
    console.log(`Usuario B (${USUARIO_B}): HTTP ${rB.status} ${JSON.stringify(rB.body)}`);
    console.log(`Cobros recibidos por la pasarela simulada: ${cobros.length}`);
    console.log(`##VIAJE_ID=${viajeId}`);
    console.log(`##ASIENTO=${ASIENTO}`);
    console.log('Datos dejados en la base (sin limpiar). Consultas sugeridas:');
    console.log(`  SELECT r.id, r.usuario_id, u.email, r.estado, r.valor FROM reservas r JOIN usuarios u ON u.id = r.usuario_id WHERE r.viaje_id = ${viajeId} AND r.asiento = ${ASIENTO} ORDER BY r.creada_en;`);
    console.log(`  SELECT viaje_id, numero, estado, bloqueado_hasta FROM asientos WHERE viaje_id = ${viajeId} AND numero = ${ASIENTO};`);
  } finally {
    limpiarNock();
    nock.enableNetConnect();
    await ctx.pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
