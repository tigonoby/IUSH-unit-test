// Reproduce el vacío de EN_VERIFICACION (DEF-07, caso CD-06) FUERA de Jest y deja los datos en la base.
// Mismo patrón que la prueba CD-06: la pasarela no responde (timeout) -> reserva EN_VERIFICACION y asiento
// BLOQUEADO; luego se simula que pasaron los 10 min del bloqueo y un tercer usuario intenta comprar el asiento.
// Usa el arnés tests/integracion/soporte/entorno.ts (app real + PostgreSQL rutasegura_test + nock).
//
// Uso (desde la raíz del repo, con Docker arriba):
//   npm run db:reset:test
//   npx tsx docs/evidencias/scripts/reproducir-en-verificacion.ts
//   docker compose exec -T db psql -U ruta -d rutasegura_test -c "<consulta que imprime el script>"
//   npm run db:reset:test            # al terminar, para dejar la base limpia
import nock from 'nock';
import {
  crearContexto, crearViaje, limpiarBase, limpiarNock, prepararNock, reservar, simularPasarela, token, URL_BD_PRUEBAS,
} from '../../../tests/integracion/soporte/entorno';

const USUARIO_A = 'regular@rutasegura.test';
const USUARIO_C = 'estudiante@rutasegura.test';
const TARJETA = '4111111111111111';
const ASIENTO = 30;

async function main(): Promise<void> {
  prepararNock();
  const ctx = crearContexto();
  try {
    console.log(`Base: ${URL_BD_PRUEBAS.replace(/:[^:@]+@/, ':****@')}`);
    await limpiarBase(ctx.pool);
    const viajeId = await crearViaje(ctx.pool);
    const [tkA, tkC] = await Promise.all([token(ctx.app, USUARIO_A), token(ctx.app, USUARIO_C)]);
    console.log(`Viaje de prueba creado: id=${viajeId}; asiento=${ASIENTO}`);

    simularPasarela('timeout');
    const rA = await reservar(ctx.app, tkA, { viajeId, asiento: ASIENTO, tarjeta: TARJETA });
    console.log(`1) Usuario A (${USUARIO_A}), pasarela sin respuesta (timeout): HTTP ${rA.status} ${JSON.stringify(rA.body)}`);

    const antes = await ctx.pool.query(
      `SELECT estado, bloqueado_hasta, round(extract(epoch FROM bloqueado_hasta - now()))::int AS seg_restantes
       FROM asientos WHERE viaje_id = $1 AND numero = $2`, [viajeId, ASIENTO]);
    console.log(`   Asiento justo después: ${JSON.stringify(antes.rows[0])}`);

    // Igual que CD-06: se simula que ya pasaron los 10 minutos del bloqueo.
    await ctx.pool.query(
      `UPDATE asientos SET bloqueado_hasta = now() - interval '1 minute' WHERE viaje_id = $1 AND numero = $2`,
      [viajeId, ASIENTO],
    );
    console.log("2) Simulamos el vencimiento: UPDATE asientos SET bloqueado_hasta = now() - interval '1 minute'");

    limpiarNock();
    const { cobros } = simularPasarela('aprobado');
    const rC = await reservar(ctx.app, tkC, { viajeId, asiento: ASIENTO, tarjeta: TARJETA });
    console.log(`3) Usuario C (${USUARIO_C}) intenta el mismo asiento con pago aprobado: HTTP ${rC.status} ${JSON.stringify(rC.body)}`);
    console.log(`   Cobros recibidos por la pasarela para C: ${cobros.length}`);
    console.log(`##VIAJE_ID=${viajeId}`);
    console.log(`##ASIENTO=${ASIENTO}`);
    console.log('Datos dejados en la base (sin limpiar). Consultas sugeridas:');
    console.log(`  SELECT r.id, r.usuario_id, u.email, r.estado, r.valor FROM reservas r JOIN usuarios u ON u.id = r.usuario_id WHERE r.viaje_id = ${viajeId} AND r.asiento = ${ASIENTO} ORDER BY r.creada_en;`);
    console.log(`  SELECT viaje_id, numero, estado, bloqueado_hasta, now() AS ahora, bloqueado_hasta < now() AS bloqueo_vencido FROM asientos WHERE viaje_id = ${viajeId} AND numero = ${ASIENTO};`);
  } finally {
    limpiarNock();
    nock.enableNetConnect();
    await ctx.pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
