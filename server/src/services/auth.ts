import { hash } from '@node-rs/argon2';

import { getPrisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';

type Registration = {
  email: string;
  password: string;
  displayName: string;
  locale: 'en' | 'my';
};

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
      select: {
        id: true,
        email: true,
        displayName: true,
        locale: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
    }

    throw error;
  }
}
