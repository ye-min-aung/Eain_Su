import { describe, expect, it } from 'vitest';

import { apiFixture } from './fixtures/api.js';

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Household community', () => {
  it('isolates posts and polls by apartment and replaces a member’s vote', async () => {
    const fixture = apiFixture();
    const { api, prisma } = fixture;
    try {
      const [owner, member, outsider] = await Promise.all([
        fixture.createUser('Owner'), fixture.createUser('Member'), fixture.createUser('Outsider'),
      ]);
      const apartment = await prisma.apartment.create({
        data: {
          name: 'Community house', inviteCode: owner.id.slice(-8), createdById: owner.id,
          members: { create: [{ userId: owner.id, role: 'admin' }, { userId: member.id, role: 'member' }] },
        },
      });
      const base = `/api/v1/apartments/${apartment.id}/community`;
      expect((await api.post(`${base}/posts`).set('Authorization', member.authorization).send({ kind: 'notice', body: 'Private notice' })).status).toBe(403);
      expect((await api.post(`${base}/posts`).set('Authorization', owner.authorization).send({ kind: 'notice', body: 'Private notice' })).status).toBe(201);
      expect((await api.post(`${base}/posts`).set('Authorization', member.authorization).send({ kind: 'message', body: 'Hello' })).status).toBe(201);
      expect((await api.get(`${base}/posts?kind=message`).set('Authorization', outsider.authorization)).status).toBe(404);
      const chat = await api.get(`${base}/posts?kind=message`).set('Authorization', member.authorization);
      expect(chat.body.items).toEqual([expect.objectContaining({ body: 'Hello', authorName: 'Member' })]);
      const poll = await api.post(`${base}/polls`).set('Authorization', owner.authorization)
        .send({ question: 'Meeting day?', options: ['Tuesday', 'Friday'] });
      expect(poll.status).toBe(201);
      const vote = `${base}/polls/${String(poll.body.id)}/vote`;
      expect((await api.patch(vote).set('Authorization', outsider.authorization).send({ choice: 0 })).status).toBe(404);
      expect((await api.patch(vote).set('Authorization', member.authorization).send({ choice: 2 })).status).toBe(400);
      expect((await api.patch(vote).set('Authorization', member.authorization).send({ choice: 0 })).status).toBe(204);
      expect((await api.patch(vote).set('Authorization', member.authorization).send({ choice: 1 })).status).toBe(204);
      const results = await api.get(`${base}/polls`).set('Authorization', member.authorization);
      expect(results.body.items).toEqual([expect.objectContaining({
        myChoice: 1, options: [{ label: 'Tuesday', votes: 0 }, { label: 'Friday', votes: 1 }],
      })]);
    } finally {
      await fixture.cleanup();
    }
  });
});
