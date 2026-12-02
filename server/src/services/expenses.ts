import { getPrisma } from '../db/client.js';
import { Prisma, type ExpenseCategory } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { buildPage, readCursor } from '../lib/pagination.js';
import { expenseShares, type Split } from './expense-split.js';
import { requireApartmentRole, withApartmentWrite } from './membership-access.js';

const person = { select: { id: true, displayName: true } } as const;
const expenseFields = {
  id: true, apartmentId: true, title: true, category: true, amountMmk: true,
  paidBy: person, createdBy: person, spentAt: true, note: true, createdAt: true, updatedAt: true,
  shares: { orderBy: { userId: 'asc' }, select: { userId: true, user: person, amountMmk: true } },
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

function expenseView({ shares, amountMmk, ...expense }: ExpenseRow) {
  return {
    ...expense,
    amountMmk: jsonMoney(amountMmk),
    shares: shares.map(({ userId, user, amountMmk }) => ({ userId, displayName: user.displayName, amountMmk: jsonMoney(amountMmk) })),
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
    const paid = new Map(paidRows.map((row) => [row.paidById, row._sum.amountMmk ?? 0n]));
    const owed = new Map(owedRows.map((row) => [row.userId, row._sum.amountMmk ?? 0n]));

    return members.map(({ user }) => {
      const paidMmk = paid.get(user.id) ?? 0n;
      const owedMmk = owed.get(user.id) ?? 0n;
      return { userId: user.id, displayName: user.displayName, paidMmk: jsonMoney(paidMmk), owedMmk: jsonMoney(owedMmk), balanceMmk: jsonMoney(paidMmk - owedMmk) };
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
