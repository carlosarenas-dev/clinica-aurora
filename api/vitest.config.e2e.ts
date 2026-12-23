import { defineConfig } from 'vitest/config';

// Base propia para las pruebas: se vacía en cada corrida, por eso su nombre debe terminar en «_test».
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://dental:dental@localhost:5432/dental_test';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL,
      JWT_SECRET: 'solo-para-pruebas-0123456789-0123456789',
      WA_TOKEN: '',
      WA_PHONE_NUMBER_ID: '',
      WA_APP_SECRET: 'secreto-de-pruebas',
      SUNAT_KEY_PATH: 'node_modules/.cache/aurora-e2e/key.pem',
      SUNAT_CERT_PATH: 'node_modules/.cache/aurora-e2e/cert.pem',
    },
  },
});
