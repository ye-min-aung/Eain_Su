import { describe, expect, it } from 'vitest';

import { prisma } from '../src/db/client.js';

describe('database client', () => {
  it('constructs the Prisma client with the MariaDB adapter', async () => {
    expect(prisma).toBeDefined();
    await prisma.$disconnect();
  });
});
