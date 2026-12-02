import { getPrisma } from '../db/client.js';
import { Prisma, type ElectricityStatus } from '../generated/prisma/client.js';
import { buildPage, readCursor } from '../lib/pagination.js';
import { requireApartmentRole, withApartmentWrite } from './membership-access.js';

const summary = {
  id: true, apartmentId: true, status: true, note: true, changedAt: true,
  changedBy: { select: { id: true, displayName: true } },
} satisfies Prisma.ElectricityStatusHistorySelect;

const newest: Prisma.ElectricityStatusHistoryOrderByWithRelationInput[] = [{ changedAt: 'desc' }, { id: 'desc' }];

export function getElectricity(apartmentId: string, userId: string, options: { cursor?: string; limit?: number }) {
  const limit = options.limit ?? 20;
  const after = readCursor(options.cursor);

  return getPrisma().$transaction(async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId);
    const data = await transaction.electricityStatusHistory.findMany({
      where: {
        apartmentId,
        OR: after ? [{ changedAt: { lt: after.time } }, { changedAt: after.time, id: { lt: after.id } }] : undefined,
      },
      orderBy: newest, take: limit + 1, select: summary,
    });
    const current = after
      ? await transaction.electricityStatusHistory.findFirst({ where: { apartmentId }, orderBy: newest, select: summary })
      : data[0] ?? null;
    return { current, ...buildPage(data, limit, (row) => row.changedAt) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function appendElectricity(apartmentId: string, userId: string, input: { status: ElectricityStatus; note?: string | null }) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, ['admin', 'member']);
    return transaction.electricityStatusHistory.create({
      data: { ...input, apartmentId, changedById: userId, changedAt: new Date() },
      select: summary,
    });
  });
}
