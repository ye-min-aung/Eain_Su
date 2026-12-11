import { createHash, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { getPrisma } from '../src/db/client.js';
import { accessTokenKey, issueAccessToken } from '../src/lib/access-token.js';
import { requireApartmentRole } from '../src/services/membership-access.js';

const auth = '/api/v1/auth';
const password = 'a test account password';
const userIds: string[] = [];

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

describe.skipIf(!process.env.AUTH_TEST_DATABASE_URL)('Auth session integration', () => {
  let app: ReturnType<typeof createApp>;
  let email: string;
  let userId: string;

  beforeEach(async () => {
    app = createApp();
    email = `${randomUUID()}@example.com`;
    const registration = await request(app).post(`${auth}/register`).send({
      email, password, displayName: 'မင်္ဂလာပါ', locale: 'my',
    });
    expect(registration.status).toBe(201);
    userId = registration.body.id;
    userIds.push(userId);
  });

  afterAll(async () => {
    const prisma = getPrisma();
    try {
      await prisma.apartment.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function login(): Promise<string> {
    const response = await request(app).post(`${auth}/login`).set('User-Agent', 'Eain Su tests').send({
      email: ` ${email.toUpperCase()} `,
      password,
    });
    expect(response.status).toBe(200);
    const token: unknown = response.body.refreshToken;
    if (typeof token !== 'string') throw new Error('Login response is missing the refresh token');
    return token;
  }

  function refresh(refreshToken: string) {
    return request(app).post(`${auth}/refresh`).send({ refreshToken });
  }

  function logout(refreshToken: string) {
    return request(app).post(`${auth}/logout`).send({ refreshToken });
  }

  it('issues a signed 15-minute access token and persists the refresh hash', async () => {
    const response = await request(app).post(`${auth}/login`).set('User-Agent', 'Eain Su tests').send({
      email,
      password,
    });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({ expiresIn: 900, user: { id: userId, email, locale: 'my' } });
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(response.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const { payload } = await jwtVerify(response.body.accessToken, accessTokenKey(), {
      algorithms: ['HS256'], issuer: 'eainsu-api', audience: 'eainsu-app',
    });
    expect(payload).toMatchObject({ sub: userId, type: 'access', exp: expect.any(Number) });
    expect(Number(payload.exp) - Number(payload.iat)).toBe(900);

    const row = await getPrisma().refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(response.body.refreshToken) },
    });
    expect(row).toMatchObject({ userId, revokedAt: null, userAgent: 'Eain Su tests' });
    expect(row.familyId).toBe(row.id);
    expect(row.tokenHash).not.toBe(response.body.refreshToken);
  });

  it('accepts legacy short passwords at login without relaxing registration', async () => {
    const legacy = await request(app).post(`${auth}/login`).send({ email: 'absent@example.com', password: 'short' });
    const registration = await request(app).post(`${auth}/register`).send({
      email: `short-${randomUUID()}@example.com`, password: 'short', displayName: 'Short password',
    });

    expect(legacy.status).toBe(401);
    expect(registration.status).toBe(400);
  });

  it('returns identical credential errors for an unknown email or wrong password', async () => {
    const wrong = await request(app).post(`${auth}/login`).send({ email, password: 'wrong password' });
    const unknown = await request(app).post(`${auth}/login`).send({ email: 'absent@example.com', password });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await getPrisma().refreshToken.count({ where: { userId } })).toBe(0);
  });

  it('rotates once under concurrency and revokes the winning replacement on reuse', async () => {
    const original = await login();
    const unrelated = await login();
    const concurrent = await Promise.all([refresh(original), refresh(original)]);
    expect(concurrent.map(({ status }) => status).sort()).toEqual([200, 401]);

    const replacement: string = concurrent.find(({ status }) => status === 200)?.body.refreshToken;
    expect(replacement).not.toBe(original);
    const first = await getPrisma().refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashToken(original) },
      include: { replacedBy: true },
    });
    expect(first.revokedAt).toBeInstanceOf(Date);
    expect(first.replacedBy?.revokedAt).toBeInstanceOf(Date);
    expect(first.replacedBy?.expiresAt).toEqual(first.expiresAt);
    expect((await refresh(replacement)).status).toBe(401);
    expect((await refresh(unrelated)).status).toBe(200);
  });

  it('rejects expired refresh tokens and does not create a successor', async () => {
    const token = await login();
    await getPrisma().refreshToken.update({
      where: { tokenHash: hashToken(token) },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const result = await refresh(token);
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe('INVALID_TOKEN');
    expect(await getPrisma().refreshToken.count({ where: { userId } })).toBe(1);
  });

  it('revokes the session even if logout races with refresh', async () => {
    const original = await login();
    const [rotation, signOut] = await Promise.all([refresh(original), logout(original)]);
    expect(signOut.status).toBe(204);
    expect([200, 401]).toContain(rotation.status);
    if (rotation.status === 200) expect((await refresh(rotation.body.refreshToken)).status).toBe(401);

    expect((await logout(original)).status).toBe(204);
    expect((await logout('unknown-token')).status).toBe(204);
    expect(await getPrisma().refreshToken.count({ where: { userId, revokedAt: null } })).toBe(0);
  });

  it('returns only the caller and their memberships from GET /me', async () => {
    const prisma = getPrisma();
    const apartment = await prisma.apartment.create({
      data: {
        name: 'My apartment', inviteCode: randomUUID().slice(0, 8), createdById: userId,
        members: { create: { userId, role: 'admin' } },
      },
    });
    const response = await request(app).get('/api/v1/me')
      .set('Authorization', `Bearer ${await issueAccessToken(userId)}`);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      user: { id: userId, email, locale: 'my' },
      memberships: [{ apartment: { id: apartment.id, name: apartment.name }, role: 'admin' }],
    });
    expect(response.body.user).not.toHaveProperty('passwordHash');
    await expect(requireApartmentRole(prisma, apartment.id, userId, ['admin'])).resolves.toBe('admin');
    await expect(requireApartmentRole(prisma, apartment.id, userId, ['guest'])).rejects.toMatchObject({ statusCode: 403 });
    await expect(requireApartmentRole(prisma, apartment.id, 'nonmember', ['admin'])).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rejects missing, forged, expired, and wrong-type tokens', async () => {
    const now = Math.floor(Date.now() / 1000);
    const sign = (type: string, issuedAt: number, expiration: number, key = accessTokenKey()) =>
      new SignJWT({ type }).setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer('eainsu-api').setAudience('eainsu-app').setSubject(userId).setJti(randomUUID())
        .setIssuedAt(issuedAt).setExpirationTime(expiration).sign(key);
    const invalid = [
      'malformed',
      await sign('access', now, now + 900, new Uint8Array(32).fill(51)),
      await sign('access', now - 901, now - 1),
      await sign('refresh', now, now + 900),
      await issueAccessToken('no-longer-a-user'),
    ];
    const missing = await request(app).get('/api/v1/me');
    expect(missing.status).toBe(401);
    expect(missing.headers['www-authenticate']).toBe('Bearer');

    for (const token of invalid) {
      const result = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
      expect(result.status).toBe(401);
      expect(result.body.error.code).toBe('UNAUTHORIZED');
    }
  });
});
