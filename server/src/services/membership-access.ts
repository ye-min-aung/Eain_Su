import type { ApartmentRole, Prisma } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';

export const memberApartmentFields = {
  id: true, name: true, address: true, inviteCode: true, createdAt: true, updatedAt: true,
} satisfies Prisma.ApartmentSelect;

export async function requireApartmentRole(
  database: Prisma.TransactionClient, apartmentId: string, userId: string, roles?: readonly ApartmentRole[],
): Promise<ApartmentRole> {
  const membership = await database.apartmentMember.findUnique({
    where: { apartmentId_userId: { apartmentId, userId } },
    select: { role: true },
  });
  if (!membership) throw new AppError(404, 'NOT_FOUND', 'Apartment not found');
  if (roles && !roles.includes(membership.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this action');
  }
  return membership.role;
}
