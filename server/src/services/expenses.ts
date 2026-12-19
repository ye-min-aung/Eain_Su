import { getPrisma } from '../db/client.js';
import { Prisma, type ExpenseCategory } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { buildPage, readCursor } from '../lib/pagination.js';
import { expenseShares, type Split } from './expense-split.js';
import { requireApartmentRole, withApartmentWrite } from './membership-access.js';

const person = { select: { id: true, displayName: true } } as const;
const expenseFields = {
  id: true, apartmentId: true, title: true, category: true, amountMmk: true,
  paidBy: person, createdBy: person, spentAt: true, note: true, receiptFormat: true, createdAt: true, updatedAt: true,
  shares: { orderBy: { userId: 'asc' }, select: { userId: true, user: person, amountMmk: true, settledAt: true } },
} satisfies Prisma.ExpenseSelect;

type ExpenseRow = Prisma.ExpenseGetPayload<{ select: typeof expenseFields }>;
type ExpenseInput = {
  title: string; category: ExpenseCategory; amountMmk: number; paidById: string;
  spentAt: Date; note?: string | null; split: Split;
};
type ExpenseFilters = { category?: ExpenseCategory; from?: Date; to?: Date; limit?: number; cursor?: string };

function expenseNotFound(): AppError {
  return new AppError(404, 'NOT_FOUND', 'Expense not found');
}

function jsonMoney(value: bigint): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new AppError(500, 'INTERNAL_ERROR', 'Expense total exceeds supported precision');
  return amount;
}

function expenseView({ shares, amountMmk, receiptFormat, ...expense }: ExpenseRow) {
  return {
    ...expense,
    hasReceipt: receiptFormat !== null,
    amountMmk: jsonMoney(amountMmk),
    shares: shares.map(({ userId, user, amountMmk, settledAt }) => ({ userId, displayName: user.displayName, amountMmk: jsonMoney(amountMmk), settledAt })),
  };
}

export async function listExpenses(apartmentId: string, userId: string, filters: ExpenseFilters) {
  const prisma = getPrisma();
  await requireApartmentRole(prisma, apartmentId, userId);
  const after = readCursor(filters.cursor);
  const limit = filters.limit ?? 20;
  const rows = await prisma.expense.findMany({
    where: {
      apartmentId,
      category: filters.category,
      spentAt: { gte: filters.from, lt: filters.to },
      OR: after ? [{ spentAt: { lt: after.time } }, { spentAt: after.time, id: { lt: after.id } }] : undefined,
    },
    orderBy: [{ spentAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    select: expenseFields,
  });
  const page = buildPage(rows, limit, (expense) => expense.spentAt);
  return { items: page.items.map(expenseView), nextCursor: page.nextCursor };
}

export async function getExpense(apartmentId: string, expenseId: string, userId: string) {
  const prisma = getPrisma();
  await requireApartmentRole(prisma, apartmentId, userId);
  const expense = await prisma.expense.findUnique({ where: { id: expenseId, apartmentId }, select: expenseFields });
  if (!expense) throw expenseNotFound();
  return expenseView(expense);
}

export async function createExpense(apartmentId: string, userId: string, input: ExpenseInput) {
  const { split, amountMmk, ...fields } = input;
  const total = BigInt(amountMmk);
  const shares = expenseShares(total, fields.paidById, split);
  const people = [...new Set([fields.paidById, ...shares.map(({ userId }) => userId)])];

  const expense = await withApartmentWrite(apartmentId, async (transaction) => {
    const role = await requireApartmentRole(transaction, apartmentId, userId, ['admin', 'member']);
    if (role !== 'admin' && fields.paidById !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only admins can record an expense paid by another member');
    }
    const count = await transaction.apartmentMember.count({ where: { apartmentId, userId: { in: people } } });
    if (count !== people.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'The payer and all participants must belong to this apartment');
    }
    return transaction.expense.create({
      data: { ...fields, apartmentId, createdById: userId, amountMmk: total, shares: { createMany: { data: shares } } },
      select: expenseFields,
    });
  });
  return expenseView(expense);
}

export function deleteExpense(apartmentId: string, expenseId: string, userId: string) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, ['admin']);
    const result = await transaction.expense.deleteMany({ where: { apartmentId, id: expenseId } });
    if (result.count === 0) throw expenseNotFound();
  });
}

export function getBalances(apartmentId: string, userId: string) {
  return getPrisma().$transaction(async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId);
    const members = await transaction.apartmentMember.findMany({
      where: { apartmentId }, orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }], select: { user: person },
    });
    const paidRows = await transaction.expense.groupBy({ by: ['paidById'], where: { apartmentId }, _sum: { amountMmk: true } });
    const owedRows = await transaction.expenseShare.groupBy({ by: ['userId'], where: { apartmentId }, _sum: { amountMmk: true } });
    const settlements = await transaction.$queryRaw<{ payerId: string; memberId: string; amount: Prisma.Decimal }[]>`
      SELECT e.paid_by_id AS payerId, s.user_id AS memberId, SUM(s.amount_mmk) AS amount
      FROM expense_shares s JOIN expenses e ON e.apartment_id = s.apartment_id AND e.id = s.expense_id
      WHERE s.apartment_id = ${apartmentId} AND s.settled_at IS NOT NULL
      GROUP BY e.paid_by_id, s.user_id
    `;
    const adjustment = new Map<string, bigint>();
    for (const { payerId, memberId, amount } of settlements) {
      const paid = BigInt(amount.toFixed(0));
      adjustment.set(payerId, (adjustment.get(payerId) ?? 0n) - paid);
      adjustment.set(memberId, (adjustment.get(memberId) ?? 0n) + paid);
    }
    const paid = new Map(paidRows.map((row) => [row.paidById, row._sum.amountMmk ?? 0n]));
    const owed = new Map(owedRows.map((row) => [row.userId, row._sum.amountMmk ?? 0n]));

    const items = members.map(({ user }) => {
      const paidMmk = paid.get(user.id) ?? 0n;
      const owedMmk = owed.get(user.id) ?? 0n;
      return { userId: user.id, displayName: user.displayName, paidMmk: jsonMoney(paidMmk), owedMmk: jsonMoney(owedMmk), balanceMmk: jsonMoney(paidMmk - owedMmk + (adjustment.get(user.id) ?? 0n)) };
    });
    const unpaid = await transaction.$queryRaw<{ payerId: string; payerName: string; memberId: string; memberName: string; amount: Prisma.Decimal }[]>`
      SELECT e.paid_by_id AS payerId, payer.display_name AS payerName,
        s.user_id AS memberId, member.display_name AS memberName, SUM(s.amount_mmk) AS amount
      FROM expense_shares s
      JOIN expenses e ON e.apartment_id = s.apartment_id AND e.id = s.expense_id
      JOIN users payer ON payer.id = e.paid_by_id
      JOIN users member ON member.id = s.user_id
      WHERE s.apartment_id = ${apartmentId} AND s.settled_at IS NULL AND s.user_id <> e.paid_by_id
      GROUP BY e.paid_by_id, payer.display_name, s.user_id, member.display_name
      ORDER BY s.user_id, e.paid_by_id
    `;
    return { items, outstanding: unpaid.map(({ amount, ...pair }) => ({ ...pair, amountMmk: jsonMoney(BigInt(amount.toFixed(0))) })) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function setShareSettlement(apartmentId: string, expenseId: string, userId: string, memberId: string, settled: boolean) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    const role = await requireApartmentRole(transaction, apartmentId, userId, ['admin', 'member']);
    const expense = await transaction.expense.findUnique({
      where: { id: expenseId, apartmentId }, select: { paidById: true },
    });
    if (!expense) throw expenseNotFound();
    if (role !== 'admin' && expense.paidById !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the payer or an admin can record a settlement');
    }
    if (expense.paidById === memberId) throw new AppError(400, 'VALIDATION_ERROR', 'The payer’s own share needs no settlement');
    const where = { apartmentId_expenseId_userId: { apartmentId, expenseId, userId: memberId } };
    const share = await transaction.expenseShare.findUnique({ where, select: { settledAt: true } });
    if (!share) throw new AppError(404, 'NOT_FOUND', 'Expense share not found');
    if (Boolean(share.settledAt) === settled) return share;
    return transaction.expenseShare.update({ where, data: { settledAt: settled ? new Date() : null }, select: { settledAt: true } });
  });
}
