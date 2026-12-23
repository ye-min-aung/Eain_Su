import { Router } from 'express';
import { z } from 'zod';

import { env } from '../config/env.js';
import { getPrisma } from '../db/client.js';
import { AppError } from '../lib/app-error.js';
import { buildPage, pageFields, readCursor } from '../lib/pagination.js';
import { resourceId } from '../lib/validation.js';
import { limitRequests } from '../middleware/rate-limit.js';
import { authenticatedUserId, requireAuthentication } from '../middleware/require-authentication.js';
import { lockAccount } from '../services/account-lock.js';

const pageInput = z.strictObject(pageFields);
const directoryInput = pageInput.extend({ q: z.string().trim().max(120).optional() });
const moderationInput = z.strictObject({ suspended: z.boolean(), reason: z.string().trim().min(3).max(300) });
const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
const userFields = {
  id: true, email: true, displayName: true, createdAt: true, suspendedAt: true,
} as const;
const auditFields = {
  id: true, actorId: true, targetUserId: true, suspended: true, reason: true, createdAt: true,
} as const;

function beforeCursor(value?: string) {
  const cursor = readCursor(value);
  if (!cursor) return {};
  return { OR: [{ createdAt: { lt: cursor.time } }, { createdAt: cursor.time, id: { lt: cursor.id } }] };
}

function prefix(query?: string) {
  return query?.replace(/[\\%_]/g, '\\$&');
}

export function createSuperAdminRouter() {
  const router = Router();
  router.use(requireAuthentication);
  router.use((request, _response, next) => {
    if (!env.SUPER_ADMIN_USER_IDS.includes(authenticatedUserId(request))) {
      throw new AppError(403, 'FORBIDDEN', 'Platform administrator access is required');
    }
    next();
  });
  router.use(limitRequests(90, 60_000));

  router.get('/overview', async (_request, response) => {
    const prisma = getPrisma();
    const [users, households] = await Promise.all([prisma.user.count(), prisma.apartment.count()]);
    response.json({ users, households });
  });

  router.get('/users', async (request, response) => {
    const { q, cursor, limit = 25 } = directoryInput.parse(request.query);
    const search = prefix(q);
    const rows = await getPrisma().user.findMany({
      where: {
        ...beforeCursor(cursor),
        AND: search ? [{ OR: [{ displayName: { startsWith: search } }, { email: { startsWith: search } }, { id: q }] }] : undefined,
      },
      orderBy: [...orderBy], take: limit + 1,
      select: { ...userFields, _count: { select: { memberships: true } } },
    });
    response.json(buildPage(rows.map((row) => ({
      ...row, protectedAccount: env.SUPER_ADMIN_USER_IDS.includes(row.id),
    })), limit, (row) => row.createdAt));
  });

  router.get('/households', async (request, response) => {
    const { q, cursor, limit = 25 } = directoryInput.parse(request.query);
    const search = prefix(q);
    const rows = await getPrisma().apartment.findMany({
      where: { ...beforeCursor(cursor), AND: search ? [{ OR: [{ name: { startsWith: search } }, { id: q }] }] : undefined },
      orderBy: [...orderBy], take: limit + 1,
      select: { id: true, name: true, createdAt: true, _count: { select: { members: true } } },
    });
    response.json(buildPage(rows, limit, (row) => row.createdAt));
  });

  router.get('/users/:userId/audit', async (request, response) => {
    const targetUserId = resourceId.parse(request.params.userId);
    const { cursor, limit = 20 } = pageInput.parse(request.query);
    const rows = await getPrisma().accountModerationEvent.findMany({
      where: { targetUserId, ...beforeCursor(cursor) },
      orderBy: [...orderBy], take: limit + 1, select: auditFields,
    });
    response.json(buildPage(rows, limit, (row) => row.createdAt));
  });

  router.patch('/users/:userId/status', async (request, response) => {
    const actorId = authenticatedUserId(request);
    const userId = resourceId.parse(request.params.userId);
    const { suspended, reason } = moderationInput.parse(request.body);
    const result = await getPrisma().$transaction(async (transaction) => {
      const account = await lockAccount(transaction, userId);
      if (!account) throw new AppError(404, 'NOT_FOUND', 'User not found');
      const targetUserId = account.id;
      if (env.SUPER_ADMIN_USER_IDS.includes(targetUserId)) {
        throw new AppError(403, 'PROTECTED_ACCOUNT', 'Platform administrators are managed through server configuration');
      }
      if (Boolean(account.suspendedAt) === suspended) {
        return { changed: false, suspendedAt: account.suspendedAt };
      }
      const now = new Date();
      const { suspendedAt } = await transaction.user.update({
        where: { id: targetUserId },
        data: { suspendedAt: suspended ? now : null, sessionVersion: suspended ? { increment: 1 } : undefined },
        select: { suspendedAt: true },
      });
      if (suspended) {
        await transaction.refreshToken.updateMany({ where: { userId: targetUserId, revokedAt: null }, data: { revokedAt: now } });
      }
      await transaction.accountModerationEvent.create({
        data: { actorId, targetUserId, suspended, reason }, select: { id: true },
      });
      return { changed: true, suspendedAt };
    });
    response.json(result);
  });

  return router;
}
