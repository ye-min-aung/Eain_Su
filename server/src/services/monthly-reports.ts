import { getPrisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { requireApartmentRole } from './membership-access.js';

export function reportMonthBounds(month: string) {
  const start = new Date(`${month}-01T00:00:00+06:30`);
  const next = new Date(`${month}-01T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: new Date(next.getTime() - 390 * 60_000) };
}

export function getMonthlyReport(apartmentId: string, userId: string, month: string) {
  const { start, end } = reportMonthBounds(month);
  return getPrisma().$transaction(async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId);
    const expenses = await transaction.expense.groupBy({
      by: ['category'], where: { apartmentId, spentAt: { gte: start, lt: end } },
      _sum: { amountMmk: true }, _count: true, orderBy: { category: 'asc' },
    });
    const shares = await transaction.$queryRaw<{ outstanding: Prisma.Decimal | null }[]>`
      SELECT SUM(s.amount_mmk) AS outstanding
      FROM expenses e JOIN expense_shares s ON s.apartment_id = e.apartment_id AND s.expense_id = e.id
      WHERE e.apartment_id = ${apartmentId} AND e.spent_at >= ${start} AND e.spent_at < ${end}
        AND s.settled_at IS NULL AND s.user_id <> e.paid_by_id
    `;
    return {
      month,
      totalMmk: expenses.reduce((total, item) => total + (item._sum.amountMmk ?? 0n), 0n).toString(),
      outstandingMmk: shares[0]?.outstanding?.toFixed(0) ?? '0',
      categories: expenses.map(({ category, _sum, _count }) => ({ category, totalMmk: (_sum.amountMmk ?? 0n).toString(), count: _count })),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
