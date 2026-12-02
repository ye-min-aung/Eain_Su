import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { apiFixture } from './fixtures/api.js';

const root = '/api/v1/apartments';

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Electricity history', () => {
  let fixture: ReturnType<typeof apiFixture>;
  beforeEach(() => { fixture = apiFixture(); });
  afterEach(async () => { await fixture.cleanup(); });

  it('records append-only history, keeps current status on later pages, and enforces tenant roles', async () => {
    const { api, prisma } = fixture;
    const [owner, member, guest, outsider] = await Promise.all([
      fixture.createUser('Owner'), fixture.createUser('Member'), fixture.createUser('Guest'), fixture.createUser('Outsider'),
    ]);
    const created = await api.post(root).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    await prisma.apartmentMember.createMany({ data: [
      { apartmentId: id, userId: member.id, role: 'member' },
      { apartmentId: id, userId: guest.id, role: 'guest' },
    ] });
    const path = `${root}/${id}/electricity`;
    const initial = await api.get(path).set('Authorization', guest.authorization);
    expect(initial.status).toBe(200);
    expect(initial.body).toEqual({ current: null, items: [], nextCursor: null });
    expect((await api.get(path).set('Authorization', outsider.authorization)).status).toBe(404);
    expect((await api.post(path).set('Authorization', guest.authorization).send({ status: 'offline' })).status).toBe(403);

    const first = await api.post(path).set('Authorization', member.authorization).send({ status: 'offline', note: ' မီးပျက် ' });
    const latest = await api.post(path).set('Authorization', owner.authorization).send({ status: 'online' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ status: 'offline', note: 'မီးပျက်', changedBy: { id: member.id } });
    expect(latest.status).toBe(201);
    const page = await api.get(`${path}?limit=1`).set('Authorization', guest.authorization);
    expect(page.status).toBe(200);
    expect(page.body).toEqual({ current: latest.body, items: [latest.body], nextCursor: expect.any(String) });
    const older = await api.get(`${path}?limit=1&cursor=${page.body.nextCursor}`).set('Authorization', guest.authorization);
    expect(older.body).toEqual({ current: latest.body, items: [first.body], nextCursor: null });
    expect((await api.patch(`${path}/${first.body.id}`).set('Authorization', owner.authorization).send({ status: 'online' })).status).toBe(404);
    expect(await prisma.electricityStatusHistory.count({ where: { apartmentId: id } })).toBe(2);
  });
});
