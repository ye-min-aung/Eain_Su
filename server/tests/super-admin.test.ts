import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { issueAccessToken } from '../src/lib/access-token.js';

const { findUnique, count, findMany, lock, update, revoke, audit, transaction } = vi.hoisted(() => {
  const lock = vi.fn();
  const update = vi.fn();
  const revoke = vi.fn();
  const audit = vi.fn();
  return {
    findUnique: vi.fn(), count: vi.fn(), findMany: vi.fn(), lock, update, revoke, audit,
    transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run({
      $queryRaw: lock, user: { update }, refreshToken: { updateMany: revoke }, accountModerationEvent: { create: audit },
    })),
  };
});

vi.mock('../src/db/client.js', () => ({
  getPrisma: () => ({
    user: { findUnique, count, findMany }, apartment: { count }, $transaction: transaction,
  }),
}));

const root = '/api/v1/super-admin';
const adminId = 'csuperadmin00000000000000';
const userId = 'cregularuser0000000000000';
const configuredAdmins = env.SUPER_ADMIN_USER_IDS;
const app = createApp();

async function bearer(id: string, version = 0) {
  return 'Bearer ' + await issueAccessToken(id, version);
}

describe('super-admin portal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    env.SUPER_ADMIN_USER_IDS = [adminId];
    findUnique.mockResolvedValue({ suspendedAt: null, sessionVersion: 0 });
    count.mockResolvedValue(1);
  });
  afterEach(() => { env.SUPER_ADMIN_USER_IDS = configuredAdmins; });

  it('serves the portal and allows platform access only to configured accounts', async () => {
    const page = await request(app).get('/super-admin/').expect(200);
    expect(page.text).toContain('src="/admin/logo.png"');
    await request(app).get('/super-admin/portal.js').expect(200);
    await request(app).get(root + '/overview').expect(401);
    await request(app).get(root + '/overview').set('Authorization', await bearer(userId)).expect(403);
    expect(count).not.toHaveBeenCalled();
    await request(app).get(root + '/overview').set('Authorization', await bearer(adminId))
      .expect('Cache-Control', 'no-store').expect(200, { users: 1, households: 1 });
  });

  it('limits user results and uses an explicit projection without credential fields', async () => {
    const createdAt = new Date('2026-12-20T00:00:00.000Z');
    findMany.mockResolvedValue([
      { id: adminId, createdAt, email: 'admin@example.com' },
      { id: userId, createdAt, email: 'user@example.com' },
    ]);
    const response = await request(app).get(root + '/users?q=admin&limit=1').set('Authorization', await bearer(adminId)).expect(200);
    expect(response.body).toMatchObject({ items: [{ id: adminId, protectedAccount: true }], nextCursor: expect.any(String) });
    const [query] = findMany.mock.calls[0] as [Prisma.UserFindManyArgs];
    expect(query.take).toBe(2);
    expect(query.select).not.toHaveProperty('passwordHash');
    expect(query.select).not.toHaveProperty('refreshTokens');
  });

  it('revokes refresh sessions and records a reason when suspending, then preserves the new session version on restore', async () => {
    const authorization = await bearer(adminId);
    const suspendedAt = new Date('2026-12-20T00:00:00.000Z');
    lock.mockResolvedValueOnce([{ id: userId, suspendedAt: null, sessionVersion: 0 }])
      .mockResolvedValueOnce([{ id: userId, suspendedAt, sessionVersion: 1 }]);
    update.mockResolvedValueOnce({ suspendedAt }).mockResolvedValueOnce({ suspendedAt: null });
    await request(app).patch(root + '/users/' + userId + '/status').set('Authorization', authorization)
      .send({ suspended: true, reason: 'Policy violation' }).expect(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sessionVersion: { increment: 1 } }) }));
    expect(revoke).toHaveBeenCalledWith(expect.objectContaining({ where: { userId, revokedAt: null } }));
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      data: { actorId: adminId, targetUserId: userId, suspended: true, reason: 'Policy violation' },
    }));

    findUnique.mockResolvedValueOnce({ suspendedAt, sessionVersion: 1 });
    await request(app).get('/api/v1/apartments').set('Authorization', await bearer(userId)).expect(401);
    await request(app).patch(root + '/users/' + userId + '/status').set('Authorization', authorization)
      .send({ suspended: false, reason: 'Appeal accepted' }).expect(200, { changed: true, suspendedAt: null });
    expect(revoke).toHaveBeenCalledTimes(1);
    findUnique.mockResolvedValueOnce({ suspendedAt: null, sessionVersion: 1 });
    await request(app).get('/api/v1/apartments').set('Authorization', await bearer(userId)).expect(401);
  });

  it('protects configured admins using the canonical database ID', async () => {
    lock.mockResolvedValueOnce([{ id: adminId, suspendedAt: null, sessionVersion: 0 }]);
    await request(app).patch(root + '/users/' + adminId.toUpperCase() + '/status').set('Authorization', await bearer(adminId))
      .send({ suspended: true, reason: 'Test protection' }).expect(403);
    expect(update).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
});
