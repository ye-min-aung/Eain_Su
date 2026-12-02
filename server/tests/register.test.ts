import { verify } from '@node-rs/argon2';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { Prisma } from '../src/generated/prisma/client.js';

const endpoint = '/api/v1/auth/register';
const input = {
  email: '  ROOMMATE@example.com  ',
  password: '  Secure passphrase  ',
  displayName: '  မင်္ဂလာပါ  ',
};
const timestamp = new Date('2026-11-27T10:15:30.000Z');
const createdUser = {
  id: 'test-user-id',
  email: 'roommate@example.com',
  displayName: 'မင်္ဂလာပါ',
  locale: 'en',
  createdAt: timestamp,
  updatedAt: timestamp,
};

const { create } = vi.hoisted(() => ({
  create: vi.fn<(args: Prisma.UserCreateArgs) => Promise<typeof createdUser>>(),
}));
vi.mock('../src/db/client.js', () => ({ getPrisma: () => ({ user: { create } }) }));

describe('POST /api/v1/auth/register', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp();
    create.mockReset().mockRejectedValue(new Error('Unexpected user creation'));
  });

  it('normalizes input, hashes the original password, and returns only public user fields', async () => {
    create.mockResolvedValue(createdUser);

    const response = await request(app).post(endpoint).send(input);

    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      ...createdUser,
      createdAt: timestamp.toISOString(),
      updatedAt: timestamp.toISOString(),
    });

    expect(create).toHaveBeenCalledTimes(1);
    const args = create.mock.calls[0]?.[0];
    expect(args).toEqual({
      data: {
        email: createdUser.email,
        displayName: createdUser.displayName,
        locale: 'en',
        passwordHash: expect.stringMatching(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/),
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        locale: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    expect(await verify(args?.data.passwordHash ?? '', input.password)).toBe(true);
  });

  it('preserves an explicit Burmese locale', async () => {
    create.mockResolvedValue({ ...createdUser, locale: 'my' });

    const response = await request(app).post(endpoint).send({ ...input, locale: 'my' });

    expect(response.status).toBe(201);
    expect(response.body.locale).toBe('my');
    expect(create.mock.calls[0]?.[0].data.locale).toBe('my');
  });

  it.each([
    { email: 'invalid-email' },
    { email: `${'x'.repeat(244)}@example.com` },
    { password: 'short' },
    { password: '🔑'.repeat(4) },
    { password: 'x'.repeat(129) },
    { displayName: '   ' },
    { displayName: 'x'.repeat(101) },
    { locale: 'zz' },
    { role: 'admin' },
  ])('rejects invalid input before accessing the database (%o)', async (overrides) => {
    const response = await request(app).post(endpoint).send({ ...input, ...overrides });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects malformed or missing JSON without logging the body', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const malformed = await request(app)
      .post(endpoint)
      .type('json')
      .send('{"password":"malformed secret"');
    const missing = await request(app).post(endpoint);

    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
    expect(malformed.text).not.toContain('malformed secret');
    expect(missing.status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it('rejects oversized JSON before accessing the database', async () => {
    const response = await request(app)
      .post(endpoint)
      .send({ ...input, displayName: 'x'.repeat(8192) });

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(create).not.toHaveBeenCalled();
  });

  it('uses the unique database index to handle duplicate registrations', async () => {
    create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: 'test' },
    ));

    const response = await request(app).post(endpoint).send(input);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'Email is already registered' },
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('keeps database error details out of responses and logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    create.mockRejectedValue(new Error('database connection detail'));

    const response = await request(app).post(endpoint).send(input);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(response.text).not.toContain('database connection detail');
    expect(log.mock.calls.flat().join(' ')).not.toContain('database connection detail');
  });

  it('returns 429 with a retry time before reading the next request body', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request(app).post(endpoint).send({});
      expect(response.status).toBe(400);
    }

    const response = await request(app).post(endpoint).type('json').send('{');

    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('uses the client nearest a trusted proxy and ignores earlier forwarding entries', async () => {
    app.set('trust proxy', 1);

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await request(app)
        .post(endpoint)
        .set('X-Forwarded-For', `198.51.100.${attempt}, 203.0.113.1`)
        .send({});
      expect(response.status).toBe(400);
    }

    const blockedClient = await request(app)
      .post(endpoint)
      .set('X-Forwarded-For', '198.51.100.42, 203.0.113.1')
      .send({});
    const differentClient = await request(app)
      .post(endpoint)
      .set('X-Forwarded-For', '203.0.113.2')
      .send({});

    expect(blockedClient.status).toBe(429);
    expect(differentClient.status).toBe(400);
  });
});
