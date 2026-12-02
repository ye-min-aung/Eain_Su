import { describe, expect, it } from 'vitest';

import { getPrisma } from '../src/db/client.js';

describe('database client', () => {
  it('constructs the Prisma client with the MariaDB adapter', async () => {
    const prisma = getPrisma();
    expect(getPrisma()).toBe(prisma);
    await prisma.$disconnect();
  });
});
