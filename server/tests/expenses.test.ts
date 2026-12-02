import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { apiFixture } from './fixtures/api.js';

const root = '/api/v1/apartments';
const spentAt = '2026-12-02T07:00:00.000Z';

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Apartment expenses', () => {
  let fixture: ReturnType<typeof apiFixture>;
  beforeEach(() => { fixture = apiFixture(); });
  afterEach(async () => { await fixture.cleanup(); });

  async function setup() {
    const [owner, member, outsider] = await Promise.all([
      fixture.createUser('Owner'), fixture.createUser('Member'), fixture.createUser('Outsider'),
    ]);
    const { api, prisma } = fixture;
    const created = await api.post(root).set('Authorization', owner.authorization).send({ name: 'Apartment' });
    expect(created.status).toBe(201);
    const id = String(created.body.id);
    await prisma.apartmentMember.create({ data: { apartmentId: id, userId: member.id, role: 'member' } });
    return { api, prisma, owner, member, outsider, id, path: `${root}/${id}/expenses` };
  }

  it('persists exact equal and custom shares and calculates balances from those shares', async () => {
    const { api, prisma, owner, member, id, path } = await setup();
    const bill = { title: 'မီးဖိုး', category: 'electricity', amountMmk: 101, paidById: owner.id, spentAt };
    const equal = await api.post(path).set('Authorization', owner.authorization)
      .send({ ...bill, split: { mode: 'equal', memberIds: [owner.id, member.id] } });
    expect(equal.status).toBe(201);
    expect(equal.body.shares).toEqual(expect.arrayContaining([
      { userId: owner.id, displayName: 'Owner', amountMmk: 51 },
      { userId: member.id, displayName: 'Member', amountMmk: 50 },
    ]));
    expect(await prisma.expenseShare.count({ where: { apartmentId: id, expenseId: equal.body.id } })).toBe(2);

    const custom = await api.post(path).set('Authorization', owner.authorization).send({
      ...bill, amountMmk: 40, paidById: member.id,
      split: { mode: 'custom', shares: [{ userId: owner.id, amountMmk: 12 }, { userId: member.id, amountMmk: 28 }] },
    });
    expect(custom.status).toBe(201);
    const balances = await api.get(`${path}/balances`).set('Authorization', member.authorization);
    expect(balances.status).toBe(200);
    expect(balances.body.items).toEqual(expect.arrayContaining([
      { userId: owner.id, displayName: 'Owner', paidMmk: 101, owedMmk: 63, balanceMmk: 38 },
      { userId: member.id, displayName: 'Member', paidMmk: 40, owedMmk: 78, balanceMmk: -38 },
    ]));
  });

  it('rejects invalid shares and unauthorized payers, paginates by date, and scopes deletion', async () => {
    const { api, prisma, owner, member, outsider, path } = await setup();
    const bill = { title: 'Water', category: 'water', amountMmk: 5, paidById: owner.id, spentAt };
    const post = (split: object) => api.post(path).set('Authorization', owner.authorization).send({ ...bill, split });
    expect((await post({ mode: 'equal', memberIds: [owner.id, outsider.id] })).status).toBe(400);
    expect((await post({ mode: 'equal', memberIds: [owner.id, owner.id] })).status).toBe(400);
    expect((await post({ mode: 'custom', shares: [{ userId: owner.id, amountMmk: 4 }] })).status).toBe(400);
    const split = { mode: 'equal', memberIds: [owner.id, member.id] };
    expect((await api.post(path).set('Authorization', member.authorization).send({ ...bill, split })).status).toBe(403);
    expect((await api.get(path).set('Authorization', outsider.authorization)).status).toBe(404);

    const first = await post(split);
    const second = await post(split);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const page = await api.get(`${path}?limit=1&category=water`).set('Authorization', owner.authorization);
    expect(page.status).toBe(200);
    const next = await api.get(`${path}?limit=1&category=water&cursor=${page.body.nextCursor}`).set('Authorization', owner.authorization);
    expect(next.status).toBe(200);
    expect(next.body.nextCursor).toBeNull();
    expect(new Set([page.body.items[0].id, next.body.items[0].id])).toEqual(new Set([first.body.id, second.body.id]));
    const target = `${path}/${first.body.id}`;
    expect((await api.delete(target).set('Authorization', member.authorization)).status).toBe(403);
    expect((await api.get(target).set('Authorization', outsider.authorization)).status).toBe(404);
    expect((await api.delete(target).set('Authorization', owner.authorization)).status).toBe(204);
    expect(await prisma.expenseShare.count({ where: { expenseId: first.body.id } })).toBe(0);
  });
});
