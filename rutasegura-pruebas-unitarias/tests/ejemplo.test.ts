import { esPlacaValida } from '../src/validaciones';

/**
 * PRUEBA DE EJEMPLO — patrón Arrange / Act / Assert (AAA).
 * Úsenla como guía para escribir las demás. Pueden ampliar este archivo con más casos de RN-07.
 */
describe('RN-07 esPlacaValida', () => {
  it('esPlacaValida_conFormatoEstandar_debeRetornarTrue', () => {
    // Arrange
    const placa = 'WPX482';

    // Act
    const resultado = esPlacaValida(placa);

    // Assert
    expect(resultado).toBe(true);
  });

  it('esPlacaValida_conGuionMinusculasYEspacios_debeRetornarTrue', () => {
    const placa = ' abc-123 ';

    const resultado = esPlacaValida(placa);

    expect(resultado).toBe(true);
  });

  it('esPlacaValida_conFormatoInvalido_debeRetornarFalse', () => {
    const placa = 'AB1234';

    const resultado = esPlacaValida(placa);

    expect(resultado).toBe(false);
  });

  it('esPlacaValida_conSoloDosLetras_debeRetornarFalse', () => {
    const placa = 'AB123';

    const resultado = esPlacaValida(placa);

    expect(resultado).toBe(false);
  });

  it('esPlacaValida_conSoloDosDigitos_debeRetornarFalse', () => {
    const placa = 'ABC12';

    const resultado = esPlacaValida(placa);

    expect(resultado).toBe(false);
  });

  it('esPlacaValida_conLetraEnLugarDeDigito_debeRetornarFalse', () => {
    const placa = 'ABC12A';

    const resultado = esPlacaValida(placa);

    expect(resultado).toBe(false);
  });
});
