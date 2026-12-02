import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { apiFixture } from './fixtures/api.js';

const root = '/api/v1/apartments';

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Apartment tasks', () => {
  let fixture: ReturnType<typeof apiFixture>;

  beforeEach(() => { fixture = apiFixture(); });
  afterEach(async () => { await fixture.cleanup(); });

  async function setup() {
    const [owner, member, guest, outsider] = await Promise.all([
      fixture.createUser('Owner'), fixture.createUser('Member'), fixture.createUser('Guest'), fixture.createUser('Outsider'),
    ]);
    const { api, prisma } = fixture;
    const created = await api.post(root).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    await prisma.apartmentMember.createMany({ data: [
      { apartmentId: id, userId: member.id, role: 'member' },
      { apartmentId: id, userId: guest.id, role: 'guest' },
    ] });
    return { api, owner, member, guest, outsider, id, tasks: `${root}/${id}/tasks` };
  }

  it('validates assignment, filters tasks by member and status, and preserves completion time', async () => {
    const { api, owner, member, outsider, tasks } = await setup();
    expect((await api.post(tasks).set('Authorization', owner.authorization)
      .send({ title: 'Wrong apartment', assignedToId: outsider.id })).status).toBe(400);
    const date = '2026-12-05T12:45:00+06:30';
    const created = await api.post(tasks).set('Authorization', owner.authorization)
      .send({ title: '  Kitchen  ', assignedToId: member.id, dueAt: date });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      title: 'Kitchen', assignedTo: { id: member.id }, createdBy: { id: owner.id }, status: 'pending',
      dueAt: new Date(date).toISOString(), completedAt: null,
    });
    const target = `${tasks}/${created.body.id}`;
    const complete = await api.patch(target).set('Authorization', member.authorization).send({ status: 'completed' });
    expect(complete.status).toBe(200);
    expect(complete.body.completedAt).toEqual(expect.any(String));
    const retry = await api.patch(target).set('Authorization', member.authorization).send({ status: 'completed' });
    expect(retry.body.completedAt).toBe(complete.body.completedAt);
    const listed = await api.get(`${tasks}?status=completed&assignedToMe=true`).set('Authorization', member.authorization);
    expect(listed.body.items).toEqual([retry.body]);
    expect((await api.get(`${tasks}?assignedToMe=true`).set('Authorization', owner.authorization)).body.items).toEqual([]);
    const reopened = await api.patch(target).set('Authorization', member.authorization).send({ status: 'pending' });
    expect(reopened.body.completedAt).toBeNull();
  });

  it('enforces tenant isolation and roles and clears assignments when a member leaves', async () => {
    const { api, owner, member, guest, outsider, id, tasks } = await setup();
    const created = await api.post(tasks).set('Authorization', owner.authorization)
      .send({ title: 'Trash', assignedToId: member.id });
    expect(created.status).toBe(201);
    const target = `${tasks}/${created.body.id}`;
    expect((await api.get(tasks).set('Authorization', guest.authorization)).status).toBe(200);
    expect((await api.post(tasks).set('Authorization', guest.authorization).send({ title: 'Disallowed' })).status).toBe(403);
    expect((await api.get(tasks).set('Authorization', outsider.authorization)).status).toBe(404);
    expect((await api.delete(target).set('Authorization', member.authorization)).status).toBe(403);
    const other = await api.post(root).set('Authorization', owner.authorization).send({ name: 'Another apartment' });
    expect(other.status).toBe(201);
    expect((await api.patch(`${root}/${other.body.id}/tasks/${created.body.id}`).set('Authorization', owner.authorization)
      .send({ status: 'completed' })).status).toBe(404);
    expect((await api.delete(`${root}/${id}/members/${member.id}`).set('Authorization', member.authorization)).status).toBe(204);
    expect((await api.get(tasks).set('Authorization', owner.authorization)).body.items[0].assignedTo).toBeNull();
    expect((await api.delete(target).set('Authorization', owner.authorization)).status).toBe(204);
  });
});
