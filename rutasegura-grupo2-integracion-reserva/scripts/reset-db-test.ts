// Recrea la base de PRUEBAS (rutasegura_test) sin tener que exportar DATABASE_URL a mano.
// Funciona igual en PowerShell, cmd y bash:  npm run db:reset:test
// Se usa 127.0.0.1 en lugar de localhost porque en Windows con WSL [::1]:5432 puede estar ocupado.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ruta:ruta@127.0.0.1:5432/rutasegura_test';
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('./reset-db');
