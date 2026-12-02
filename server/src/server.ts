import 'dotenv/config';

import { createApp } from './app.js';
import { env } from './config/env.js';

if (env.NODE_ENV === 'production' && !env.JWT_ACCESS_SECRET) {
  throw new Error('JWT_ACCESS_SECRET is required in production');
}

const app = createApp();

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`Eain Su API listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
});

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);

  server.close((error) => {
    if (error) {
      console.error(error);
      process.exit(1);
    }

    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
