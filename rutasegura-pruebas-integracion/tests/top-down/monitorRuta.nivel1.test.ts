import { MonitorRuta } from '../../src/monitorRuta';
import { InfoRuta } from '../../src/servicios';
import { ProveedorGPSStub } from '../stubs/ProveedorGPSStub';
import { RepositorioRutasStub } from '../stubs/RepositorioRutasStub';
import { ServicioTraficoStub } from '../stubs/ServicioTraficoStub';
import { NotificadorStub } from '../stubs/NotificadorStub';
import { ACUDIENTES, BUS_CERCA, BUS_LEJOS, HORA_ACTUAL, PLACA, crearRuta } from '../datosPrueba';

/**
 * INTEGRACIÓN DESCENDENTE (top-down) — NIVEL 1
 *
 * Se prueba el módulo de más arriba (MonitorRuta) integrado con los módulos internos reales
 * (validaciones, geo, eta, alertas), pero con TODOS sus colaboradores externos reemplazados
 * por STUBS, incluido el notificador.
 *
 *   [MonitorRuta] ──> validaciones, geo, eta, alertas (reales)
 *        │
 *        ├──> ProveedorGPSStub
 *        ├──> RepositorioRutasStub
 *        ├──> ServicioTraficoStub
 *        └──> NotificadorStub          <- en el nivel 2 se reemplaza por el real
 */
describe('Top-down N1 - MonitorRuta con todos los colaboradores como stubs', () => {
  // Patrón: cada prueba arma su propio "mundo" para no depender de otras (FIRST: Independent).
  // Por defecto: bus cerca a 10 m/s, tráfico 1.0 y la ruta de datosPrueba. Cada prueba cambia solo lo que necesita.
  function crearMonitor(
    opciones: {
      gps?: ProveedorGPSStub;
      trafico?: ServicioTraficoStub;
      ruta?: InfoRuta;
      notificador?: NotificadorStub;
    } = {}
  ) {
    const gps = opciones.gps ?? new ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 10 });
    const trafico = opciones.trafico ?? new ServicioTraficoStub(1.0);
    const rutas = new RepositorioRutasStub().conRuta(PLACA, opciones.ruta ?? crearRuta());
    const notificador = opciones.notificador ?? new NotificadorStub();
    return { monitor: new MonitorRuta(gps, rutas, trafico, notificador), gps, trafico, notificador };
  }

  describe('RN-15 placa y ruta', () => {
    it('monitorear_conPlacaInvalida_debeRetornarPlacaInvalidaSinConsultarGPS', async () => {
      // Arrange
      const { monitor, gps } = crearMonitor();

      // Act
      const reporte = await monitor.monitorear('BUS-1', HORA_ACTUAL);

      // Assert: el resultado Y la interacción con el componente de abajo
      expect(reporte.estado).toBe('PLACA_INVALIDA');
      expect(gps.llamadas).toHaveLength(0);
    });

    it('monitorear_conPlacaSinRutaAsignada_debeRetornarRutaNoEncontrada', async () => {
      // Arrange: 'ABC123' es válida, pero el repositorio solo conoce WPX482
      const { monitor, gps, notificador } = crearMonitor();

      // Act
      const reporte = await monitor.monitorear('ABC123', HORA_ACTUAL);

      // Assert: sin ruta no tiene sentido leer el GPS ni notificar
      expect(reporte.estado).toBe('RUTA_NO_ENCONTRADA');
      expect(gps.llamadas).toHaveLength(0);
      expect(notificador.llamadas).toHaveLength(0);
    });

    it('monitorear_conPlacaEnMinusculasYEspacios_debeNormalizarlaAntesDeConsultarLaRuta', async () => {
      // Arrange
      const { monitor, gps } = crearMonitor();

      // Act
      const reporte = await monitor.monitorear('  wpx482 ', HORA_ACTUAL);

      // Assert: EN_RUTA prueba que el repositorio encontró la ruta con la placa normalizada
      expect(reporte.estado).toBe('EN_RUTA');
      expect(reporte.placa).toBe('WPX482');
      expect(gps.llamadas).toEqual(['WPX482']);
    });
  });

  describe('RN-16 lectura del GPS', () => {
    it('monitorear_conGPSSinSenal_debeRetornarSinSenalYNoNotificar', async () => {
      // Arrange
      const gps = new ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 10 }).simularSinSenal();
      const { monitor, notificador } = crearMonitor({ gps });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert
      expect(reporte.estado).toBe('SIN_SENAL');
      expect(reporte.smsEnviados).toBe(0);
      expect(notificador.llamadas).toHaveLength(0);
    });

    it('monitorear_conCoordenadasFueraDeRango_debeRetornarGpsInvalidoSinConsultarTrafico', async () => {
      // Arrange
      const gps = new ProveedorGPSStub({ ...BUS_CERCA, latitud: 95, velocidadMs: 10 });
      const { monitor, trafico, notificador } = crearMonitor({ gps });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert
      expect(reporte.estado).toBe('GPS_INVALIDO');
      expect(trafico.llamadas).toBe(0);
      expect(notificador.llamadas).toHaveLength(0);
    });
  });

  describe('RN-17 servicio de tráfico', () => {
    it('monitorear_conServicioDeTraficoCaido_debeUsarFactorPorDefecto15', async () => {
      // Arrange: oráculo relativo. Ambos monitores comparten cualquier otro defecto del cálculo,
      // así que la única diferencia posible es de dónde sale el factor 1.5.
      const caido = crearMonitor({ trafico: new ServicioTraficoStub(1.0).simularCaida() });
      const conFactor15 = crearMonitor({ trafico: new ServicioTraficoStub(1.5) });

      // Act
      const reporteCaido = await caido.monitor.monitorear(PLACA, HORA_ACTUAL);
      const reporteFactor15 = await conFactor15.monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: se consultó el servicio, falló, y el monitoreo continuó como si el factor fuera 1.5
      expect(caido.trafico.llamadas).toBe(1);
      expect(reporteCaido.estado).toBe('EN_RUTA');
      expect(reporteCaido.minutosEstimados).toBe(reporteFactor15.minutosEstimados);
      expect(reporteCaido.horaEstimadaLlegada).toEqual(reporteFactor15.horaEstimadaLlegada);
    });
  });

  describe('RN-18 conversión de unidades y ETA', () => {
    it('monitorear_conVelocidadEnMetrosPorSegundo_debeConvertirlaAKmhAntesDeCalcularETA', async () => {
      // Arrange: GPS por defecto a 10 m/s
      const { monitor } = crearMonitor();

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: 10 m/s × 3.6 = 36 km/h; 1.322 km / 36 km/h × 60 = 2.2 min -> 3 min -> 06:33
      expect(reporte.distanciaKm).toBeCloseTo(1.322, 3);
      expect(reporte.minutosEstimados).toBe(3);
      expect(reporte.horaEstimadaLlegada).toEqual(new Date('2026-10-13T06:33:00-05:00'));
    });
  });

  describe('RN-19 bus detenido', () => {
    it('monitorear_conVelocidadCero_debeRetornarDetenidoSinNotificar', async () => {
      // Arrange
      const gps = new ProveedorGPSStub({ ...BUS_CERCA, velocidadMs: 0 });
      const { monitor, notificador } = crearMonitor({ gps });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: RN-19 exige distancia y ocupación (30 de 40 = 75 %), sin ETA, alerta ni SMS
      expect(reporte).toEqual({
        placa: PLACA,
        estado: 'DETENIDO',
        distanciaKm: expect.closeTo(1.322, 3),
        minutosEstimados: null,
        horaEstimadaLlegada: null,
        minutosRetraso: null,
        nivelAlerta: null,
        porcentajeOcupacion: 75,
        smsEnviados: 0,
      });
      expect(notificador.llamadas).toHaveLength(0);
    });
  });

  describe('RN-20 retraso y alerta', () => {
    it('monitorear_conBusQueLlegaAntesDeLaHoraProgramada_debeReportarRetrasoCeroYAlertaNinguna', async () => {
      // Arrange: llega 06:33 y estaba programado a las 06:45 -> va adelantado
      const ruta = crearRuta({ horaProgramadaLlegada: new Date('2026-10-13T06:45:00-05:00') });
      const { monitor } = crearMonitor({ ruta });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: el retraso nunca es negativo (RN-20)
      expect(reporte.estado).toBe('EN_RUTA');
      expect(reporte.minutosRetraso).toBe(0);
      expect(reporte.nivelAlerta).toBe('NINGUNA');
    });

    it('monitorear_conBusMuyRetrasado_debeReportarAlertaGrave', async () => {
      // Arrange: bus lejos a 5 m/s (18 km/h) con trancón severo. Según RN-01:
      // 3.314 km / 18 km/h × 60 × 3.0 = 33.1 -> 34 min -> llega 07:04, programado 06:30 -> 34 de retraso
      const gps = new ProveedorGPSStub({ ...BUS_LEJOS, velocidadMs: 5 });
      const { monitor } = crearMonitor({ gps, trafico: new ServicioTraficoStub(3.0) });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: solo la clasificación, para no depender del ETA exacto (lo cubre la prueba de RN-18)
      expect(reporte.estado).toBe('EN_RUTA');
      expect(reporte.nivelAlerta).toBe('GRAVE');
    });
  });

  describe('RN-21 llamada al notificador', () => {
    it('monitorear_debeEntregarAlNotificadorLaPlacaLosMinutosYLosAcudientesDeLaRuta', async () => {
      // Arrange
      const { monitor, notificador } = crearMonitor({ notificador: new NotificadorStub(2) });

      // Act
      const reporte = await monitor.monitorear(PLACA, HORA_ACTUAL);

      // Assert: una sola llamada, con los mismos minutos del reporte, y se reporta lo que retornó
      expect(notificador.llamadas).toEqual([
        { placa: PLACA, minutosEstimados: reporte.minutosEstimados, acudientes: ACUDIENTES },
      ]);
      expect(reporte.estado).toBe('EN_RUTA');
      expect(reporte.smsEnviados).toBe(2);
    });
  });
});
