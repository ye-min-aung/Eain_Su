import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    restoreMocks: true,
    env: {
      DATABASE_URL: 'mysql://eainsu:eainsu@localhost:3306/eainsu?sslaccept=strict',
    },
  },
});
