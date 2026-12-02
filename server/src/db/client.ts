import { PrismaMariaDb } from '@prisma/adapter-mariadb';

import { env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

function createAdapter(): PrismaMariaDb {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to connect to the database');
  }

  const url = new URL(env.DATABASE_URL);

  return new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    connectionLimit: 5,
    ssl:
      url.searchParams.get('sslaccept') === 'strict'
        ? { rejectUnauthorized: true }
        : undefined,
  });
}

let prisma: PrismaClient | undefined;

export function getPrisma(): PrismaClient {
  prisma ??= new PrismaClient({ adapter: createAdapter() });
  return prisma;
}
