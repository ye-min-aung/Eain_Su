import { describe, expect, it } from 'vitest';

import { rotateWeeklyChores, rotationWeek } from '../src/services/weekly-rotation.js';
import { apiFixture } from './fixtures/api.js';

it('uses Monday in Yangon at the week boundary', () => {
  expect(rotationWeek(new Date('2026-12-13T17:29:59Z')).startsAt.toISOString()).toBe('2026-12-06T17:30:00.000Z');
  expect(rotationWeek(new Date('2026-12-13T17:30:00Z')).dueAt.toISOString()).toBe('2026-12-20T17:29:59.999Z');
});

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Weekly chore rotation', () => {
  it('creates one occurrence per week and rotates across eligible members', async () => {
    const fixture = apiFixture();
    const { prisma } = fixture;
    try {
      const [owner, roommate, guest] = await Promise.all([
        fixture.createUser('Owner'), fixture.createUser('Roommate'), fixture.createUser('Guest'),
      ]);
      const apartment = await prisma.apartment.create({
        data: {
          name: 'Rotation house', inviteCode: owner.id.slice(-8), createdById: owner.id,
          members: { create: [{ userId: owner.id, role: 'admin' }, { userId: roommate.id, role: 'member' }, { userId: guest.id, role: 'guest' }] },
        },
      });
      const task = await prisma.task.create({
        data: { title: 'Kitchen', apartmentId: apartment.id, createdById: owner.id, weeklyRotation: true, createdAt: new Date('2026-11-30T00:00:00Z') },
      });
      const first = new Date('2026-12-07T00:00:00Z');
      await rotateWeeklyChores(first);
      await rotateWeeklyChores(first);
      await rotateWeeklyChores(new Date('2026-12-14T00:00:00Z'));
      const occurrences = await prisma.task.findMany({ where: { apartmentId: apartment.id, rotationSourceId: task.id } });
      expect(occurrences).toHaveLength(2);
      expect(new Set(occurrences.map((occurrence) => occurrence.assignedToId))).toEqual(new Set([owner.id, roommate.id]));
      expect(occurrences.every((occurrence) => !occurrence.weeklyRotation)).toBe(true);
    } finally {
      await fixture.cleanup();
    }
  });
});
