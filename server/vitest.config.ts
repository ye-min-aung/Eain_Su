import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
    env: {
      DATABASE_URL: process.env.AUTH_TEST_DATABASE_URL ?? 'mysql://eainsu:eainsu@localhost:3306/eainsu?sslaccept=strict',
      JWT_ACCESS_SECRET: 'test-only-access-secret-for-vitest-0123456789',
      CRON_SECRET: 'test-only-cron-secret-for-vitest-0123456789',
    },
  },
});
