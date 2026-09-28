import { calcularMinutosEstimados, calcularHoraEstimadaLlegada } from '../src/eta';

describe('RN-01 calcularMinutosEstimados - fórmula', () => {
  it('calcularMinutosEstimados_conDatosNormales_debeCalcularSegunFormula', () => {
    // Arrange
    const velocidadKmh = 40;
    const distanciaRestanteKm = 10;
    const factorTrafico = 1.5;

    // Act
    const resultado = calcularMinutosEstimados(velocidadKmh, distanciaRestanteKm, factorTrafico);

    // Assert
    expect(resultado).toBe(23);
  });

  it('calcularMinutosEstimados_conOtroCasoFeliz_debeCalcularSegunFormula', () => {
    // Arrange
    const velocidadKmh = 60;
    const distanciaRestanteKm = 15;
    const factorTrafico = 2.0;

    // Act
    const resultado = calcularMinutosEstimados(velocidadKmh, distanciaRestanteKm, factorTrafico);

    // Assert
    expect(resultado).toBe(30);
  });
});

describe('RN-02 calcularMinutosEstimados - bus detenido / en paradero', () => {
  it('calcularMinutosEstimados_conVelocidadCero_debeRetornarNull', () => {
    // Arrange
    const velocidadKmh = 0;
    const distanciaRestanteKm = 15;
    const factorTrafico = 3.0;

    // Act
    const resultado = calcularMinutosEstimados(velocidadKmh, distanciaRestanteKm, factorTrafico);

    // Assert
    expect(resultado).toBeNull();
  });

  it('calcularMinutosEstimados_conDistanciaCero_debeRetornarCero', () => {
    // Arrange
    const velocidadKmh = 0;
    const distanciaRestanteKm = 0;
    const factorTrafico = 1.5;

    // Act
    const resultado = calcularMinutosEstimados(velocidadKmh, distanciaRestanteKm, factorTrafico);

    // Assert
    expect(resultado).toBe(0);
  });
});

describe('RN-03 calcularMinutosEstimados - datos negativos', () => {
  it('calcularMinutosEstimados_conDistanciaNegativa_debeLanzarRangeError', () => {
    expect(() => {
      calcularMinutosEstimados(40, -5, 1.5);
    }).toThrow(RangeError);
  });

  it('calcularMinutosEstimados_conVelocidadNegativa_debeLanzarRangeError', () => {
    expect(() => {
      calcularMinutosEstimados(-10, 5, 1.5);
    }).toThrow(RangeError);
  });
});

describe('RN-04 calcularMinutosEstimados - rango del factor de tráfico', () => {
  it('calcularMinutosEstimados_conFactorEnLimiteSuperior_debeCalcular', () => {
    const resultado = calcularMinutosEstimados(30, 10, 3.0);

    expect(resultado).toBe(60);
  });

  it('calcularMinutosEstimados_conFactorFueraDeRango_debeLanzarRangeError', () => {
    expect(() => {
      calcularMinutosEstimados(30, 10, 3.1);
    }).toThrow(RangeError);
  });
});

describe('RN-05 calcularHoraEstimadaLlegada', () => {
  it('calcularHoraEstimadaLlegada_conDatosNormales_debeSumarMinutosAHoraActual', () => {
    // Arrange
    const horaActual = new Date('2026-01-01T07:00:00');
    const horaOriginalMs = horaActual.getTime();

    // Act
    const resultado = calcularHoraEstimadaLlegada(40, 0, 1.5, horaActual);

    // Assert
    expect(resultado).toEqual(new Date('2026-01-01T07:00:00'));
    expect(horaActual.getTime()).toBe(horaOriginalMs);
  });

  it('calcularHoraEstimadaLlegada_conBusDetenido_debeRetornarNull', () => {
    const horaActual = new Date('2026-01-01T07:00:00');

    const resultado = calcularHoraEstimadaLlegada(0, 15, 1.0, horaActual);

    expect(resultado).toBeNull();
  });
});
