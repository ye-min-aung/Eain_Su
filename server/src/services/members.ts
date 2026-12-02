import { getPrisma } from '../db/client.js';
import { Prisma, type ApartmentRole } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { apartmentNotFound, memberApartmentFields, requireApartmentRole, withApartmentWrite } from './membership-access.js';

const memberFields = {
  id: true, role: true, joinedAt: true,
  user: { select: { id: true, displayName: true } },
} satisfies Prisma.ApartmentMemberSelect;

function invalidInvite(): AppError {
  return new AppError(400, 'INVALID_INVITE_CODE', 'Invite code is invalid');
}

export async function joinApartment(userId: string, inviteCode: string) {
  const prisma = getPrisma();
  const apartment = await prisma.apartment.findUnique({ where: { inviteCode }, select: { id: true } });
  if (!apartment) throw invalidInvite();

  return withApartmentWrite(apartment.id, async (transaction, locked) => {
    if (locked.inviteCode !== inviteCode) throw invalidInvite();
    try {
      return await transaction.apartmentMember.create({
        data: { apartmentId: apartment.id, userId, role: 'member' },
        select: { apartment: { select: memberApartmentFields }, role: true, joinedAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'ALREADY_MEMBER', 'You already belong to this apartment');
      }
      throw error;
    }
  });
}

export async function listMembers(apartmentId: string, userId: string) {
  const apartment = await getPrisma().apartment.findFirst({
    where: { id: apartmentId, members: { some: { userId } } },
    select: { members: { orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }], select: memberFields } },
  });
  if (!apartment) throw apartmentNotFound();
  return apartment.members;
}

async function ensureAnotherAdmin(transaction: Prisma.TransactionClient, apartmentId: string, userId: string) {
  const another = await transaction.apartmentMember.findFirst({
    where: { apartmentId, role: 'admin', userId: { not: userId } },
    select: { id: true },
  });
  if (!another) throw new AppError(409, 'LAST_ADMIN', 'An apartment must keep at least one admin');
}

async function findMember(transaction: Prisma.TransactionClient, apartmentId: string, userId: string) {
  const member = await transaction.apartmentMember.findUnique({
    where: { apartmentId_userId: { apartmentId, userId } },
    select: { id: true, role: true },
  });
  if (!member) throw new AppError(404, 'NOT_FOUND', 'Member not found');
  return member;
}

export function changeMemberRole(apartmentId: string, actorId: string, userId: string, role: ApartmentRole) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, actorId, ['admin']);
    const member = await findMember(transaction, apartmentId, userId);
    if (member.role === 'admin' && role !== 'admin') await ensureAnotherAdmin(transaction, apartmentId, userId);
    return transaction.apartmentMember.update({ where: { id: member.id }, data: { role }, select: memberFields });
  });
}

export function removeMember(apartmentId: string, actorId: string, userId: string) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, actorId, actorId === userId ? undefined : ['admin']);
    const member = await findMember(transaction, apartmentId, userId);
    if (member.role === 'admin') await ensureAnotherAdmin(transaction, apartmentId, userId);
    await transaction.task.updateMany({ where: { apartmentId, assignedToId: userId }, data: { assignedToId: null } });
    await transaction.apartmentMember.delete({ where: { id: member.id } });
  });
}
