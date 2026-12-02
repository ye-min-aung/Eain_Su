import { getPrisma } from '../db/client.js';
import { Prisma, type ApartmentRole } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';

export const memberApartmentFields = {
  id: true, name: true, address: true, inviteCode: true, createdAt: true, updatedAt: true,
} satisfies Prisma.ApartmentSelect;

export function apartmentNotFound(): AppError {
  return new AppError(404, 'NOT_FOUND', 'Apartment not found');
}

export async function requireApartmentRole(
  database: Prisma.TransactionClient, apartmentId: string, userId: string, roles?: readonly ApartmentRole[],
): Promise<ApartmentRole> {
  const membership = await database.apartmentMember.findUnique({
    where: { apartmentId_userId: { apartmentId, userId } },
    select: { role: true },
  });
  if (!membership) throw apartmentNotFound();
  if (roles && !roles.includes(membership.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this action');
  }
  return membership.role;
}

export function withApartmentWrite<T>(
  apartmentId: string,
  operation: (transaction: Prisma.TransactionClient, apartment: { inviteCode: string }) => Promise<T>,
): Promise<T> {
  return getPrisma().$transaction(async (transaction) => {
    // Membership and domain writes share this lock so role checks stay valid through the mutation.
    const [apartment] = await transaction.$queryRaw<{ inviteCode: string }[]>`
      SELECT invite_code AS inviteCode FROM apartments WHERE id = ${apartmentId} FOR UPDATE
    `;
    if (!apartment) throw apartmentNotFound();
    return operation(transaction, apartment);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
