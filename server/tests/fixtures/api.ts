import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { createApp } from '../../src/app.js';
import { getPrisma } from '../../src/db/client.js';
import { issueAccessToken } from '../../src/lib/access-token.js';

export function apiFixture() {
  const api = request(createApp());
  const prisma = getPrisma();
  const userIds: string[] = [];

  async function createUser(displayName: string) {
    const { id } = await prisma.user.create({
      data: { email: `${randomUUID()}@example.com`, passwordHash: 'unused-in-this-fixture', displayName },
      select: { id: true },
    });
    userIds.push(id);
    return { id, authorization: `Bearer ${await issueAccessToken(id)}` };
  }

  async function cleanup() {
    try {
      await prisma.apartment.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  }

  return { api, prisma, createUser, cleanup };
}
