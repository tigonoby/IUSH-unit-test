import { MonitorRuta } from '../../src/monitorRuta';
import { NotificadorAcudientes } from '../../src/notificador';
import { ProveedorGPSStub } from '../stubs/ProveedorGPSStub';
import { RepositorioRutasStub } from '../stubs/RepositorioRutasStub';
import { ServicioTraficoStub } from '../stubs/ServicioTraficoStub';
import { MensajeriaStub } from '../stubs/MensajeriaStub';
import { BUS_CERCA, BUS_LEJOS, HORA_ACTUAL, PLACA, crearRuta } from '../datosPrueba';

/**
 * INTEGRACIÓN DESCENDENTE (top-down) — NIVEL 2
 *
 * Bajamos un nivel: el NotificadorStub se reemplaza por el NotificadorAcudientes REAL.
 * Ahora el stub queda un nivel más abajo: el proveedor de SMS (MensajeriaStub).
 *
 *   [MonitorRuta] ──> [NotificadorAcudientes] ──> MensajeriaStub
 *        ├──> ProveedorGPSStub
 *        ├──> RepositorioRutasStub
 *        └──> ServicioTraficoStub
 */
describe('Top-down N2 - MonitorRuta + NotificadorAcudientes real', () => {
  // Por defecto: bus cerca a 10 m/s, tráfico 1.0 y la ruta de datosPrueba.
  function crearMonitor(
    mensajeria: MensajeriaStub,
    gps = new ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 10 })
  ) {
    return new MonitorRuta(
      gps,
      new RepositorioRutasStub().conRuta(PLACA, crearRuta()),
      new ServicioTraficoStub(1.0),
      new NotificadorAcudientes(mensajeria)
    );
  }

  it('monitorear_conBusCerca_debeEnviarSMSSoloAAcudientesConNotificacionesActivas', async () => {
    // Arrange
    const mensajeria = new MensajeriaStub();
    const monitor = crearMonitor(mensajeria);

    // Act
    const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

    // Assert: el SMS llegó al final de la cadena MonitorRuta -> Notificador -> Mensajería
    expect(reporte.estado).toBe('EN_RUTA');
    expect(reporte.smsEnviados).toBe(2);
    expect(mensajeria.enviados.map((e) => e.telefono)).toEqual(['3001112233', '3007778899']);
  });

  it('monitorear_debeEnviarSMSConLosMinutosCalculadosPorEtaYNoOtros', async () => {
    // Arrange
    const mensajeria = new MensajeriaStub();
    const monitor = crearMonitor(mensajeria);

    // Act
    await monitor.monitorear(PLACA, HORA_ACTUAL);

    // Assert: 10 m/s = 36 km/h; 1.322 km -> 3 minutos (RN-18 y RN-01). Es lo que lee el acudiente.
    const textoEsperado = 'RutaSegura: el bus WPX482 llegará en aproximadamente 3 minutos.';
    expect(mensajeria.enviados.map((e) => e.mensaje)).toEqual([textoEsperado, textoEsperado]);
  });

  it('monitorear_conFalloDeUnSMS_debeReportarSoloLosEnviosExitosos', async () => {
    // Arrange: el operador rechaza el SMS a Marta
    const mensajeria = new MensajeriaStub().fallarPara('3007778899');
    const monitor = crearMonitor(mensajeria);

    // Act
    const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

    // Assert: el monitoreo no se cae y solo cuenta el envío a Luisa
    expect(reporte.estado).toBe('EN_RUTA');
    expect(reporte.smsEnviados).toBe(1);
    expect(mensajeria.enviados.map((e) => e.telefono)).toEqual(['3001112233']);
  });

  it('monitorear_conBusLejosAMasDeDiezMinutos_noDebeEnviarNingunSMS', async () => {
    // Arrange: 5 m/s = 18 km/h; 3.314 km / 18 km/h × 60 = 11.05 -> 12 minutos, sobre el umbral de 10
    const mensajeria = new MensajeriaStub();
    const monitor = crearMonitor(mensajeria, new ProveedorGPSStub({ ...BUS_LEJOS, velocidadMs: 5 }));

    // Act
    const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

    // Assert
    expect(reporte.estado).toBe('EN_RUTA');
    expect(reporte.smsEnviados).toBe(0);
    expect(mensajeria.enviados).toEqual([]);
  });
});
