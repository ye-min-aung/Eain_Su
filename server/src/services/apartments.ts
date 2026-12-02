import { randomInt } from 'node:crypto';

import { getPrisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { apartmentNotFound, memberApartmentFields, requireApartmentRole, withApartmentWrite } from './membership-access.js';

const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const inviteCodePattern = new RegExp(`^[${alphabet}]{8}$`);

function generateInviteCode(previous?: string): string {
  let code: string;
  do {
    code = Array.from({ length: 8 }, () => alphabet.charAt(randomInt(alphabet.length))).join('');
  } while (code === previous);
  return code;
}

async function retryInviteCollision<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (attempt === 5 || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }
  }
}

export function createApartment(userId: string, data: { name: string; address?: string | null }) {
  const prisma = getPrisma();
  return retryInviteCollision(() => prisma.apartment.create({
    data: {
      ...data,
      inviteCode: generateInviteCode(),
      createdById: userId,
      members: { create: { userId, role: 'admin' } },
    },
    select: memberApartmentFields,
  }));
}

export async function listApartments(userId: string) {
  const memberships = await getPrisma().apartmentMember.findMany({
    where: { userId },
    orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
    select: { apartment: { select: memberApartmentFields } },
  });
  return memberships.map(({ apartment }) => apartment);
}

export async function getApartment(apartmentId: string, userId: string) {
  const apartment = await getPrisma().apartment.findFirst({
    where: { id: apartmentId, members: { some: { userId } } },
    select: memberApartmentFields,
  });
  if (!apartment) throw apartmentNotFound();
  return apartment;
}

export function rotateInviteCode(apartmentId: string, userId: string) {
  return retryInviteCollision(() => withApartmentWrite(apartmentId, async (transaction, apartment) => {
    await requireApartmentRole(transaction, apartmentId, userId, ['admin']);
    return transaction.apartment.update({
      where: { id: apartmentId },
      data: { inviteCode: generateInviteCode(apartment.inviteCode) },
      select: { inviteCode: true },
    });
  }));
}
