import { driverNotificacion } from '../drivers/driverNotificacion';
import { MensajeriaStub } from '../stubs/MensajeriaStub';
import { ACUDIENTES, PLACA } from '../datosPrueba';

/**
 * INTEGRACIÓN ASCENDENTE (bottom-up) — eta + notificador
 *
 *   driverNotificacion  (driver: hace de MonitorRuta)
 *        ├──> eta                    (real)
 *        └──> NotificadorAcudientes  (real) ──> MensajeriaStub (stub)
 */
describe('Bottom-up - eta + notificador mediante driver', () => {
  it('driverNotificacion_conBusAOchoMinutos_debeEnviarMensajeConLosMinutosDeEta', async () => {
    // Arrange: 5 km a 40 km/h, vía libre -> 7.5 -> 8 minutos
    const mensajeria = new MensajeriaStub();

    // Act
    const r = await driverNotificacion(mensajeria, PLACA, 40, 5, 1.0, ACUDIENTES);

    // Assert: el valor producido por eta llegó intacto hasta el texto del SMS
    expect(r.minutosEstimados).toBe(8);
    expect(r.smsEnviados).toBe(2);
    expect(mensajeria.enviados[0].mensaje).toBe(
      'RutaSegura: el bus WPX482 llegará en aproximadamente 8 minutos.'
    );
  });

  it('driverNotificacion_conTraficoQueSubeElETAPorEncimaDe10_noDebeEnviarSMS', async () => {
    // Arrange: 5 km a 40 km/h = 7.5 min × 1.5 = 11.25 -> 12 minutos, por encima del umbral de 10
    const mensajeria = new MensajeriaStub();

    // Act
    const r = await driverNotificacion(mensajeria, PLACA, 40, 5, 1.5, ACUDIENTES);

    // Assert
    expect(r.minutosEstimados).toBe(12);
    expect(r.smsEnviados).toBe(0);
    expect(mensajeria.enviados).toEqual([]);
  });

  it('driverNotificacion_conBusDetenido_debePasarNullAlNotificadorYNoEnviarSMS', async () => {
    // Arrange
    const mensajeria = new MensajeriaStub();

    // Act
    const r = await driverNotificacion(mensajeria, PLACA, 0, 5, 1.0, ACUDIENTES);

    // Assert: eta entrega null y el notificador lo interpreta como "no notificar"
    expect(r.minutosEstimados).toBeNull();
    expect(r.smsEnviados).toBe(0);
    expect(mensajeria.enviados).toEqual([]);
  });

  it('driverNotificacion_conUnTelefonoQueFalla_debeContarSoloLosExitosos', async () => {
    // Arrange: el SMS a Luisa falla; Carlos tiene las notificaciones apagadas
    const mensajeria = new MensajeriaStub().fallarPara('3001112233');

    // Act
    const r = await driverNotificacion(mensajeria, PLACA, 40, 5, 1.0, ACUDIENTES);

    // Assert: el fallo de uno no detiene el envío a los demás
    expect(r.smsEnviados).toBe(1);
    expect(mensajeria.enviados.map((e) => e.telefono)).toEqual(['3007778899']);
  });
});
