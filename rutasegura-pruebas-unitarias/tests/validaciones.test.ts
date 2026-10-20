import { validarCoordenadas } from '../src/validaciones';

describe('RN-06 validarCoordenadas', () => {
  it('validarCoordenadas_conCoordenadaDeMedellin_debeRetornarTrue', () => {
    const resultado = validarCoordenadas(6.2442, -75.5812);

    expect(resultado).toBe(true);
  });

  it('validarCoordenadas_conLatitudEnLimiteSuperior_debeRetornarTrue', () => {
    const resultado = validarCoordenadas(90, 0);

    expect(resultado).toBe(true);
  });

  it('validarCoordenadas_conLatitudEnLimiteInferior_debeRetornarTrue', () => {
    const resultado = validarCoordenadas(-90, 0);

    expect(resultado).toBe(true);
  });

  it('validarCoordenadas_conLatitudNaN_debeRetornarFalse', () => {
    const resultado = validarCoordenadas(NaN, 10);

    expect(resultado).toBe(false);
  });

  it('validarCoordenadas_conLatitudJustoFueraDelLimiteSuperior_debeRetornarFalse', () => {
    const resultado = validarCoordenadas(91, 0);

    expect(resultado).toBe(false);
  });

  it('validarCoordenadas_conLatitudJustoFueraDelLimiteInferior_debeRetornarFalse', () => {
    const resultado = validarCoordenadas(-91, 0);

    expect(resultado).toBe(false);
  });
});
