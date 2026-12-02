/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/server.ts'],
  coverageReporters: ['text', 'html'],
  // Las pruebas de integración comparten la base rutasegura_test: se ejecutan en un solo proceso
  // para que un archivo no trunque las tablas mientras otro está a mitad de una prueba.
  maxWorkers: 1,
};
