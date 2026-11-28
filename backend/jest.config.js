/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  setupFiles: ['reflect-metadata', '<rootDir>/tests/setup-env.ts'],
  testTimeout: 30000,
  // La prueba de carga (RNF-04) corre aparte: npm run test:carga
  testPathIgnorePatterns: ['/node_modules/', '/tests/carga/'],
};
