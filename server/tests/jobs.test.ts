import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { apiFixture } from './fixtures/api.js';

const path = '/internal/jobs/reminders';

it('rejects missing and incorrect job secrets before accessing the database', async () => {
  const api = request(createApp());
  expect((await api.post(path)).status).toBe(401);
  expect((await api.post(path).set('x-cron-secret', 'incorrect')).status).toBe(401);
});

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Reminder queue', () => {
  let fixture: ReturnType<typeof apiFixture> | undefined;
  afterEach(async () => { await fixture?.cleanup(); });

  it('queues each due assignment once across overlapping requests', async () => {
    fixture = apiFixture();
    const { api, prisma } = fixture;
    const user = await fixture.createUser('Owner');
    const apartment = await prisma.apartment.create({
      data: { name: 'House', inviteCode: user.id.slice(-8), createdById: user.id, members: { create: { userId: user.id, role: 'admin' } } },
    });
    const dueAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.task.createMany({ data: [
      { title: 'Due soon', apartmentId: apartment.id, assignedToId: user.id, createdById: user.id, dueAt },
      { title: 'Unassigned', apartmentId: apartment.id, createdById: user.id, dueAt },
      { title: 'Complete', apartmentId: apartment.id, assignedToId: user.id, createdById: user.id, dueAt, status: 'completed', completedAt: new Date() },
    ] });
    const results = await Promise.all([1, 2].map(() => api.post(path).set('x-cron-secret', env.CRON_SECRET ?? '')));
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    expect(await prisma.taskReminder.findMany({ where: { apartmentId: apartment.id } })).toEqual([
      expect.objectContaining({ recipientId: user.id, dueAt }),
    ]);
  });
});
