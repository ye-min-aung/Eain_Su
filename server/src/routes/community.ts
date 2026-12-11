import { Router } from 'express';
import { z } from 'zod';

import { getPrisma } from '../db/client.js';
import { AppError } from '../lib/app-error.js';
import { buildPage, pageFields, readCursor } from '../lib/pagination.js';
import { resourceId } from '../lib/validation.js';
import { authenticatedUserId } from '../middleware/require-authentication.js';
import { requireApartmentRole, withApartmentWrite } from '../services/membership-access.js';

const scope = z.object({ apartmentId: resourceId });
const kindSchema = z.enum(['notice', 'message']);
const postInput = z.strictObject({ kind: kindSchema, body: z.string().trim().min(1).max(2000) });
const pollInput = z.strictObject({
  question: z.string().trim().min(1).max(160),
  options: z.array(z.string().trim().min(1).max(100)).min(2).max(6)
    .refine((options) => new Set(options.map((option) => option.toLowerCase())).size === options.length, 'Poll options must differ'),
});
const pollOptions = z.array(z.string()).min(2).max(6);
const chatWaiters = new Map<string, Set<() => void>>();
let waiterCount = 0;

export const communityRouter = Router({ mergeParams: true });

communityRouter.get('/chat-changed', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  await requireApartmentRole(getPrisma(), apartmentId, authenticatedUserId(request));
  if (response.destroyed) return;
  const waiting = chatWaiters.get(apartmentId) ?? new Set<() => void>();
  if (waiting.size >= 25 || waiterCount >= 250) throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Chat is busy');
  response.set('Cache-Control', 'no-store');
  chatWaiters.set(apartmentId, waiting);
  waiterCount++;
  let finished = false;
  function done() {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    waiting.delete(done);
    waiterCount--;
    if (!waiting.size) chatWaiters.delete(apartmentId);
    response.off('close', done);
    // The client fetches messages through a separate, authenticated read.
    if (!response.destroyed) response.status(204).end();
  }
  const timeout = setTimeout(done, 20_000);
  waiting.add(done);
  response.once('close', done);
});

communityRouter.get('/posts', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const { kind, limit = 30, cursor } = z.strictObject({ kind: kindSchema, ...pageFields }).parse(request.query);
  const database = getPrisma();
  await requireApartmentRole(database, apartmentId, authenticatedUserId(request));
  const after = readCursor(cursor);
  const rows = await database.communityPost.findMany({
    where: { apartmentId, kind, OR: after ? [{ createdAt: { lt: after.time } }, { createdAt: after.time, id: { lt: after.id } }] : undefined },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
    select: { id: true, body: true, authorName: true, createdAt: true },
  });
  response.json(buildPage(rows, limit, (row) => row.createdAt));
});

communityRouter.post('/posts', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const userId = authenticatedUserId(request);
  const { kind, body } = postInput.parse(request.body);
  const post = await withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, kind === 'notice' ? ['admin'] : ['admin', 'member']);
    const author = await transaction.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true } });
    return transaction.communityPost.create({ data: { apartmentId, kind, body, authorId: userId, authorName: author.displayName } });
  });
  if (kind === 'message') {
    for (const wake of chatWaiters.get(apartmentId) ?? []) wake();
  }
  response.status(201).json(post);
});

communityRouter.get('/polls', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const { limit = 20, cursor } = z.strictObject(pageFields).parse(request.query);
  const userId = authenticatedUserId(request);
  const database = getPrisma();
  await requireApartmentRole(database, apartmentId, userId);
  const after = readCursor(cursor);
  const rows = await database.poll.findMany({
    where: { apartmentId, OR: after ? [{ createdAt: { lt: after.time } }, { createdAt: after.time, id: { lt: after.id } }] : undefined },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
  });
  const page = buildPage(rows, limit, (poll) => poll.createdAt);
  const ids = page.items.map((poll) => poll.id);
  const [totals, votes] = await Promise.all([
    database.pollVote.groupBy({ by: ['pollId', 'choice'], where: { apartmentId, pollId: { in: ids } }, _count: true }),
    database.pollVote.findMany({ where: { apartmentId, userId, pollId: { in: ids } }, select: { pollId: true, choice: true } }),
  ]);
  response.json({
    ...page,
    items: page.items.map((poll) => ({
      ...poll, myChoice: votes.find((vote) => vote.pollId === poll.id)?.choice ?? null,
      options: pollOptions.parse(poll.options).map((label, choice) => ({
        label, votes: totals.find((total) => total.pollId === poll.id && total.choice === choice)?._count ?? 0,
      })),
    })),
  });
});

communityRouter.post('/polls', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const input = pollInput.parse(request.body);
  const poll = await withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, authenticatedUserId(request), ['admin', 'member']);
    return transaction.poll.create({ data: { apartmentId, ...input } });
  });
  response.status(201).json(poll);
});

communityRouter.patch('/polls/:pollId/vote', async (request, response) => {
  const { apartmentId, pollId } = scope.extend({ pollId: resourceId }).parse(request.params);
  const userId = authenticatedUserId(request);
  const { choice } = z.strictObject({ choice: z.int().min(0).max(5) }).parse(request.body);
  await withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, ['admin', 'member']);
    const poll = await transaction.poll.findUnique({ where: { apartmentId_id: { apartmentId, id: pollId } } });
    if (!poll) throw new AppError(404, 'NOT_FOUND', 'Poll not found');
    if (choice >= pollOptions.parse(poll.options).length) throw new AppError(400, 'VALIDATION_ERROR', 'Unknown poll option');
    await transaction.pollVote.upsert({
      where: { apartmentId_pollId_userId: { apartmentId, pollId, userId } },
      create: { apartmentId, pollId, userId, choice }, update: { choice },
    });
  });
  response.status(204).send();
});
