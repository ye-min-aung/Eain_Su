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
});
