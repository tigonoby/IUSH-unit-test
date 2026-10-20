import { NotificadorAcudientes, ServicioMensajeria, Acudiente } from '../src/notificador';

describe('RN-10 notificarProximidad - umbral de minutos', () => {
  it('notificarProximidad_conBusAMasDeDiezMinutos_noDebeEnviarSMS', async () => {
    // Arrange
    const mensajeria: jest.Mocked<ServicioMensajeria> = {
      enviarSMS: jest.fn().mockResolvedValue(true),
    };
    const notificador = new NotificadorAcudientes(mensajeria);
    const acudientes: Acudiente[] = [
      { nombre: 'Ana', telefono: '3001234567', notificacionesActivas: true },
    ];

    // Act
    const enviados = await notificador.notificarProximidad('ABC123', 11, acudientes);

    // Assert
    expect(enviados).toBe(0);
    expect(mensajeria.enviarSMS).not.toHaveBeenCalled();
  });
});

describe('RN-11 notificarProximidad - preferencias del acudiente', () => {
  it('notificarProximidad_conAcudienteConNotificacionesDesactivadas_noDebeEnviarleSMS', async () => {
    const mensajeria: jest.Mocked<ServicioMensajeria> = {
      enviarSMS: jest.fn().mockResolvedValue(true),
    };
    const notificador = new NotificadorAcudientes(mensajeria);
    const acudientes: Acudiente[] = [
      { nombre: 'Ana', telefono: '3001234567', notificacionesActivas: false },
      { nombre: 'Luis', telefono: '3007654321', notificacionesActivas: true },
    ];

    const enviados = await notificador.notificarProximidad('ABC123', 5, acudientes);

    expect(enviados).toBe(1);
    expect(mensajeria.enviarSMS).toHaveBeenCalledTimes(1);
    expect(mensajeria.enviarSMS).toHaveBeenCalledWith('3007654321', expect.any(String));
  });
});

describe('RN-12 notificarProximidad - contenido del mensaje', () => {
  it('notificarProximidad_debeEnviarMensajeConPlacaYMinutos', async () => {
    const mensajeria: jest.Mocked<ServicioMensajeria> = {
      enviarSMS: jest.fn().mockResolvedValue(true),
    };
    const notificador = new NotificadorAcudientes(mensajeria);
    const acudientes: Acudiente[] = [
      { nombre: 'Ana', telefono: '3001234567', notificacionesActivas: true },
    ];

    await notificador.notificarProximidad('WPX482', 7, acudientes);

    expect(mensajeria.enviarSMS).toHaveBeenCalledWith(
      '3001234567',
      'RutaSegura: el bus WPX482 llegará en aproximadamente 7 minutos.'
    );
  });
});

describe('RN-13 notificarProximidad - tolerancia a fallos', () => {
  it('notificarProximidad_conUnEnvioFallido_debeContinuarYContarSoloExitosos', async () => {
    const mensajeria: jest.Mocked<ServicioMensajeria> = {
      enviarSMS: jest
        .fn()
        .mockRejectedValueOnce(new Error('Sin señal'))
        .mockResolvedValueOnce(true),
    };
    const notificador = new NotificadorAcudientes(mensajeria);
    const acudientes: Acudiente[] = [
      { nombre: 'Ana', telefono: '3001234567', notificacionesActivas: true },
      { nombre: 'Luis', telefono: '3007654321', notificacionesActivas: true },
    ];

    const enviados = await notificador.notificarProximidad('ABC123', 3, acudientes);

    expect(enviados).toBe(1);
    expect(mensajeria.enviarSMS).toHaveBeenCalledTimes(2);
  });
});
