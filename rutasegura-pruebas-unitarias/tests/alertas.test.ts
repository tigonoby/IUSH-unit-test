import { determinarNivelAlerta, calcularPorcentajeOcupacion } from '../src/alertas';

describe('RN-08 determinarNivelAlerta', () => {
  it('determinarNivelAlerta_conRetrasoDeCeroMinutos_debeRetornarNinguna', () => {
    const resultado = determinarNivelAlerta(0);

    expect(resultado).toBe('NINGUNA');
  });

  it('determinarNivelAlerta_conRetrasoDeSeisMinutos_debeRetornarLeve', () => {
    const resultado = determinarNivelAlerta(6);

    expect(resultado).toBe('LEVE');
  });

  it('determinarNivelAlerta_conRetrasoDeCincoMinutos_debeRetornarNinguna', () => {
    const resultado = determinarNivelAlerta(5);

    expect(resultado).toBe('NINGUNA');
  });

  it('determinarNivelAlerta_conRetrasoDeDiezMinutos_debeRetornarLeve', () => {
    const resultado = determinarNivelAlerta(10);

    expect(resultado).toBe('LEVE');
  });

  it('determinarNivelAlerta_conRetrasoDeQuinceMinutos_debeRetornarLeve', () => {
    const resultado = determinarNivelAlerta(15);

    expect(resultado).toBe('LEVE');
  });

  it('determinarNivelAlerta_conRetrasoDeDieciseisMinutos_debeRetornarGrave', () => {
    const resultado = determinarNivelAlerta(16);

    expect(resultado).toBe('GRAVE');
  });

  it('determinarNivelAlerta_conRetrasoNegativo_debeLanzarRangeError', () => {
    expect(() => {
      determinarNivelAlerta(-1);
    }).toThrow(RangeError);
  });
});

describe('RN-09 calcularPorcentajeOcupacion', () => {
  it('calcularPorcentajeOcupacion_conBusMedioLleno_debeRetornar50', () => {
    const resultado = calcularPorcentajeOcupacion(20, 40);

    expect(resultado).toBe(50);
  });

  it('calcularPorcentajeOcupacion_conSobrecupo_debeSuperar100', () => {
    const resultado = calcularPorcentajeOcupacion(45, 40);

    expect(resultado).toBe(112.5);
  });

  it('calcularPorcentajeOcupacion_conCapacidadCero_debeLanzarRangeError', () => {
    expect(() => {
      calcularPorcentajeOcupacion(10, 0);
    }).toThrow(RangeError);
  });

  it('calcularPorcentajeOcupacion_conEstudiantesNegativos_debeLanzarRangeError', () => {
    expect(() => {
      calcularPorcentajeOcupacion(-5, 40);
    }).toThrow(RangeError);
  });

  it('calcularPorcentajeOcupacion_conDecimalPeriodico_debeRedondearAUnDecimal', () => {
    const resultado = calcularPorcentajeOcupacion(1, 3);

    expect(resultado).toBe(33.3);
  });
});
