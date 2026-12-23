import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { getPrisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { accessTokenLifetime, issueAccessToken } from '../lib/access-token.js';
import { AppError } from '../lib/app-error.js';
import { lockAccount } from './account-lock.js';

type Registration = {
  email: string;
  password: string;
  displayName: string;
  locale: 'en' | 'my';
};

export const publicUserFields = {
  id: true,
  email: true,
  displayName: true,
  locale: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const refreshTokenLifetime = 30 * 24 * 60 * 60 * 1000;
// A valid hash of random bytes keeps unknown-email attempts on the same Argon2 path.
const dummyPasswordHash = '$argon2id$v=19$m=19456,t=2,p=1$Ba4FY5BwLwnVUA1jhPk0ag$NVXr6jfFFNg6vqZK2ZJ4CikJQEzeo59pmK00D4gc2Zc';
const issuedRefreshToken = /^[A-Za-z0-9_-]{43}$/;

export async function registerUser({ email, password, displayName, locale }: Registration) {
  const prisma = getPrisma();
  // The library defaults to Argon2id and generates a random salt for each hash.
  const passwordHash = await hash(password, {
    memoryCost: 19 * 1024,
    timeCost: 2,
    parallelism: 1,
  });

  try {
    return await prisma.user.create({
      data: { email, passwordHash, displayName, locale },
      select: publicUserFields,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
    }

    throw error;
  }
}

function refreshTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function createTokenPair(userId: string, sessionVersion: number) {
  return {
    accessToken: await issueAccessToken(userId, sessionVersion),
    refreshToken: randomBytes(32).toString('base64url'),
    expiresIn: accessTokenLifetime,
  };
}

function invalidCredentials(): AppError {
  return new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
}

export async function loginUser(email: string, password: string, userAgent?: string) {
  const prisma = getPrisma();
  const record = await prisma.user.findUnique({
    where: { email },
    select: { ...publicUserFields, passwordHash: true },
  });
  if (!record) {
    await verify(dummyPasswordHash, password);
    throw invalidCredentials();
  }

  const { passwordHash, ...user } = record;
  if (!(await verify(passwordHash, password))) throw invalidCredentials();

  return prisma.$transaction(async (transaction) => {
    const account = await lockAccount(transaction, user.id);
    if (!account || account.suspendedAt) throw invalidCredentials();
    const pair = await createTokenPair(user.id, account.sessionVersion);
    const familyId = randomUUID();
    await transaction.refreshToken.create({
      data: {
        id: familyId,
        familyId,
        userId: user.id,
        tokenHash: refreshTokenHash(pair.refreshToken),
        expiresAt: new Date(Date.now() + refreshTokenLifetime),
        userAgent: userAgent?.slice(0, 255),
      },
      select: { id: true },
    });
    return { ...pair, user };
  });
}

async function withRefreshToken<T>(
  token: string,
  run: (transaction: Prisma.TransactionClient, tokenId: string, familyId: string, sessionVersion: number) => Promise<T>,
): Promise<T | null> {
  if (!issuedRefreshToken.test(token)) return null;

  const prisma = getPrisma();
  const tokenRef = await prisma.refreshToken.findUnique({
    where: { tokenHash: refreshTokenHash(token) },
    select: { id: true, familyId: true, userId: true },
  });
  if (!tokenRef) return null;

  return prisma.$transaction(async (transaction) => {
    const account = await lockAccount(transaction, tokenRef.userId);
    if (!account || account.suspendedAt) return null;
    // Every mutation in the family locks its original row before reading token state.
    const root = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM refresh_tokens WHERE id = ${tokenRef.familyId} FOR UPDATE
    `;
    if (root.length === 0) return null;

    return run(transaction, tokenRef.id, tokenRef.familyId, account.sessionVersion);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

async function revokeFamily(transaction: Prisma.TransactionClient, familyId: string, now: Date) {
  await transaction.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: now },
  });
}

export async function rotateRefreshToken(token: string, userAgent?: string) {
  const pair = await withRefreshToken(token, async (transaction, id, familyId, sessionVersion) => {
    const current = await transaction.refreshToken.findUnique({
      where: { id },
      select: { userId: true, revokedAt: true, expiresAt: true },
    });
    const now = new Date();
    if (!current || current.expiresAt <= now) return null;

    if (current.revokedAt) {
      await revokeFamily(transaction, familyId, now);
      return null;
    }

    const replacement = await createTokenPair(current.userId, sessionVersion);
    const next = await transaction.refreshToken.create({
      data: {
        userId: current.userId,
        familyId,
        tokenHash: refreshTokenHash(replacement.refreshToken),
        expiresAt: current.expiresAt,
        userAgent: userAgent?.slice(0, 255),
      },
      select: { id: true },
    });
    await transaction.refreshToken.update({
      where: { id },
      data: { revokedAt: now, replacedByTokenId: next.id },
      select: { id: true },
    });

    return replacement;
  });

  if (!pair) throw new AppError(401, 'INVALID_TOKEN', 'Refresh token is invalid');
  return pair;
}

export async function logoutUser(token: string): Promise<void> {
  await withRefreshToken(token, (transaction, _id, familyId) =>
    revokeFamily(transaction, familyId, new Date()),
  );
}
