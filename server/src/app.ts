import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';

import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './middleware/not-found.js';
import { apartmentRouter } from './routes/apartments.js';
import { createAuthRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { jobsRouter } from './routes/jobs.js';
import { meRouter } from './routes/me.js';
import { createSuperAdminRouter } from './routes/super-admin.js';

const adminDirectory = fileURLToPath(new URL('../admin/', import.meta.url));
const superAdminDirectory = fileURLToPath(new URL('../super-admin/', import.meta.url));

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use('/admin', express.static(adminDirectory, { dotfiles: 'ignore' }));
  app.use('/super-admin', express.static(superAdminDirectory, { dotfiles: 'ignore' }));
  app.use(
    cors({
      origin:
        env.CORS_ORIGIN === '*'
          ? '*'
          : env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    }),
  );
  app.use('/api/v1/auth', createAuthRouter());
  app.use(express.json({ limit: '1mb' }));
  app.use('/health', healthRouter);
  app.use('/internal/jobs', jobsRouter);
  app.use('/api/v1/me', meRouter);
  app.use('/api/v1/apartments', apartmentRouter);
  app.use('/api/v1/super-admin', createSuperAdminRouter());

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
