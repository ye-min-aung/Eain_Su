import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { apiFixture } from './fixtures/api.js';

const apartments = '/api/v1/apartments';
const invitePattern = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Apartments', () => {
  let fixture: ReturnType<typeof apiFixture>;

  beforeEach(() => { fixture = apiFixture(); });
  afterEach(async () => { await fixture.cleanup(); });

  it('creates the apartment and admin membership together, lists it, and returns details', async () => {
    const owner = await fixture.createUser('Owner');
    const { api, prisma } = fixture;
    const created = await api.post(apartments).set('Authorization', owner.authorization)
      .send({ name: '  တိုက်ခန်း  ', address: ' Yangon ' });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'တိုက်ခန်း', address: 'Yangon', inviteCode: expect.stringMatching(invitePattern) });
    const membership = await prisma.apartmentMember.findUniqueOrThrow({
      where: { apartmentId_userId: { apartmentId: created.body.id, userId: owner.id } },
    });
    expect(membership.role).toBe('admin');

    const next = await api.post(apartments).set('Authorization', owner.authorization).send({ name: 'Second' });
    expect(next.status).toBe(201);
    const listed = await api.get(apartments).set('Authorization', owner.authorization);
    const detail = await api.get(`${apartments}/${created.body.id}`).set('Authorization', owner.authorization);
    expect(listed.body).toEqual({ items: [next.body, created.body] });
    expect(detail.body).toEqual(created.body);
  });

  it('hides apartments from nonmembers and restricts invite rotation to admins', async () => {
    const { api, prisma } = fixture;
    const [owner, guest, outsider] = await Promise.all([
      fixture.createUser('Owner'), fixture.createUser('Guest'), fixture.createUser('Outsider'),
    ]);
    const created = await api.post(apartments).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    await prisma.apartmentMember.create({ data: { apartmentId: created.body.id, userId: guest.id, role: 'guest' } });
    const path = `${apartments}/${created.body.id}`;
    const rotate = `${path}/invite-code/rotate`;

    expect((await api.get(path)).status).toBe(401);
    expect((await api.get(apartments).set('Authorization', outsider.authorization)).body).toEqual({ items: [] });
    expect((await api.get(path).set('Authorization', outsider.authorization)).status).toBe(404);
    expect((await api.get(path).set('Authorization', guest.authorization)).status).toBe(200);
    expect((await api.post(rotate).set('Authorization', outsider.authorization)).status).toBe(404);
    expect((await api.post(rotate).set('Authorization', guest.authorization)).status).toBe(403);

    const rotated = await api.post(rotate).set('Authorization', owner.authorization);
    expect(rotated.status).toBe(200);
    expect(rotated.body.inviteCode).toMatch(invitePattern);
    expect(rotated.body.inviteCode).not.toBe(created.body.inviteCode);
    expect(await prisma.apartment.findUnique({ where: { inviteCode: created.body.inviteCode } })).toBeNull();
  });

  it('joins with a current case-insensitive invite and prevents duplicate membership', async () => {
    const [owner, roommate] = await Promise.all([fixture.createUser('Owner'), fixture.createUser('Roommate')]);
    const { api, prisma } = fixture;
    const created = await api.post(apartments).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    const path = `${apartments}/${created.body.id}`;
    const invite = await api.post(`${path}/invite-code/rotate`).set('Authorization', owner.authorization);
    expect(invite.status).toBe(200);

    const join = (inviteCode: unknown) => api.post(`${apartments}/join`).set('Authorization', roommate.authorization).send({ inviteCode });
    const expired = await join(created.body.inviteCode);
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('INVALID_INVITE_CODE');
    const active = String(invite.body.inviteCode).toLowerCase();
    const results = await Promise.all([join(active), join(active)]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 201)?.body).toMatchObject({
      role: 'member', apartment: { id: created.body.id },
    });
    expect(await prisma.apartmentMember.count({ where: { apartmentId: created.body.id, userId: roommate.id } })).toBe(1);
  });

  it('guards admin changes and leaves exactly one admin under concurrent departures', async () => {
    const [owner, roommate, outsider] = await Promise.all([
      fixture.createUser('Owner'), fixture.createUser('Roommate'), fixture.createUser('Outsider'),
    ]);
    const { api, prisma } = fixture;
    const created = await api.post(apartments).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    const members = `${apartments}/${created.body.id}/members`;
    const join = await api.post(`${apartments}/join`).set('Authorization', roommate.authorization).send({ inviteCode: created.body.inviteCode });
    expect(join.status).toBe(201);

    expect((await api.get(members).set('Authorization', outsider.authorization)).status).toBe(404);
    const listed = await api.get(members).set('Authorization', roommate.authorization);
    expect(listed.body.items).toEqual([
      { id: expect.any(String), role: 'admin', joinedAt: expect.any(String), user: { id: owner.id, displayName: 'Owner' } },
      { id: expect.any(String), role: 'member', joinedAt: expect.any(String), user: { id: roommate.id, displayName: 'Roommate' } },
    ]);
    expect((await api.patch(`${members}/${roommate.id}`).set('Authorization', roommate.authorization).send({ role: 'admin' })).status).toBe(403);
    const lastAdmin = await api.patch(`${members}/${owner.id}`).set('Authorization', owner.authorization).send({ role: 'guest' });
    expect(lastAdmin.status).toBe(409);
    expect(lastAdmin.body.error.code).toBe('LAST_ADMIN');
    expect((await api.patch(`${members}/${roommate.id}`).set('Authorization', owner.authorization).send({ role: 'admin' })).status).toBe(200);

    const departures = await Promise.all([owner, roommate].map((actor) =>
      api.delete(`${members}/${actor.id}`).set('Authorization', actor.authorization),
    ));
    expect(departures.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect(await prisma.apartmentMember.count({ where: { apartmentId: created.body.id, role: 'admin' } })).toBe(1);
  });
});
