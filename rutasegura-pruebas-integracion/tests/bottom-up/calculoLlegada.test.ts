import { driverCalculoLlegada } from '../drivers/driverCalculoLlegada';
import { BUS_CERCA, BUS_LEJOS, HORA_ACTUAL, PARADERO_COLEGIO } from '../datosPrueba';

/**
 * INTEGRACIÓN ASCENDENTE (bottom-up) — geo + eta + alertas
 *
 * Aquí MonitorRuta "no existe": el DRIVER (tests/drivers/driverCalculoLlegada.ts) hace su papel
 * llamando a los módulos de bajo nivel en el orden correcto.
 *
 *   driverCalculoLlegada  (driver, reemplaza a MonitorRuta)
 *        ├──> geo       (real)
 *        ├──> eta       (real)
 *        └──> alertas   (real)
 */
describe('Bottom-up - geo + eta + alertas mediante driver', () => {
  // Escenario base: bus cerca, vía libre, programado a las 06:40. Cada prueba cambia solo lo suyo.
  const base = {
    bus: BUS_CERCA,
    paradero: PARADERO_COLEGIO,
    velocidadKmh: 30,
    factorTrafico: 1.0,
    horaActual: HORA_ACTUAL,
    horaProgramadaLlegada: new Date('2026-10-13T06:40:00-05:00'),
  };

  it('driverCalculoLlegada_conBusCercaAViaLibre_debeEncadenarDistanciaETAyAlerta', () => {
    // Act
    const r = driverCalculoLlegada(base);

    // Assert: 1.322 km a 30 km/h = 2.64 min -> 3 min -> llega 06:33, antes de las 06:40
    expect(r.distanciaKm).toBeCloseTo(1.322, 3);
    expect(r.minutosEstimados).toBe(3);
    expect(r.horaEstimadaLlegada).toEqual(new Date('2026-10-13T06:33:00-05:00'));
    expect(r.minutosRetraso).toBe(0);
    expect(r.nivelAlerta).toBe('NINGUNA');
  });

  it('driverCalculoLlegada_conBusLejosYTrancon_debeReportarAlertaGrave', () => {
    // Act
    const r = driverCalculoLlegada({ ...base, bus: BUS_LEJOS, velocidadKmh: 15, factorTrafico: 3.0 });

    // Assert: 3.314 km a 15 km/h = 13.26 min × 3.0 = 39.77 -> 40 min -> llega 07:10, 30 min tarde
    expect(r.distanciaKm).toBeCloseTo(3.314, 3);
    expect(r.minutosEstimados).toBe(40);
    expect(r.horaEstimadaLlegada).toEqual(new Date('2026-10-13T07:10:00-05:00'));
    expect(r.minutosRetraso).toBe(30);
    expect(r.nivelAlerta).toBe('GRAVE');
  });

  it('driverCalculoLlegada_conRetrasoDeExactamente15Minutos_debeReportarAlertaLeve', () => {
    // Act: llega 06:33 y debía llegar 06:18 -> 15 minutos, límite superior de LEVE (RN-08)
    const r = driverCalculoLlegada({
      ...base,
      horaProgramadaLlegada: new Date('2026-10-13T06:18:00-05:00'),
    });

    // Assert
    expect(r.minutosEstimados).toBe(3);
    expect(r.minutosRetraso).toBe(15);
    expect(r.nivelAlerta).toBe('LEVE');
  });

  it('driverCalculoLlegada_conBusEnElParadero_debeRetornarCeroMinutos', () => {
    // Act: el bus está en las mismas coordenadas del paradero
    const r = driverCalculoLlegada({ ...base, bus: PARADERO_COLEGIO });

    // Assert
    expect(r.distanciaKm).toBe(0);
    expect(r.minutosEstimados).toBe(0);
    expect(r.horaEstimadaLlegada).toEqual(HORA_ACTUAL);
    expect(r.minutosRetraso).toBe(0);
    expect(r.nivelAlerta).toBe('NINGUNA');
  });

  it('driverCalculoLlegada_conBusDetenido_debeRetornarETAyAlertaNull', () => {
    // Act
    const r = driverCalculoLlegada({ ...base, velocidadKmh: 0 });

    // Assert: la distancia se calcula, pero sin velocidad eta retorna null y no hay alerta
    expect(r.distanciaKm).toBeCloseTo(1.322, 3);
    expect(r.minutosEstimados).toBeNull();
    expect(r.horaEstimadaLlegada).toBeNull();
    expect(r.minutosRetraso).toBeNull();
    expect(r.nivelAlerta).toBeNull();
  });
});
