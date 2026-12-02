import { Router } from 'express';
import { z } from 'zod';

import { pageFields } from '../lib/pagination.js';
import { dateTime, resourceId } from '../lib/validation.js';
import { authenticatedUserId } from '../middleware/require-authentication.js';
import { createExpense, deleteExpense, getBalances, getExpense, listExpenses } from '../services/expenses.js';

const category = z.enum(['electricity', 'water', 'internet', 'rent', 'other']);
const positiveMoney = z.int().positive();
const split = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('equal'), memberIds: z.array(resourceId).min(1).max(100) }),
  z.strictObject({ mode: z.literal('custom'), shares: z.array(z.strictObject({ userId: resourceId, amountMmk: positiveMoney })).min(1).max(100) }),
]);
const input = z.strictObject({
  title: z.string().trim().min(1).max(160), category, amountMmk: positiveMoney, paidById: resourceId,
  spentAt: dateTime, note: z.string().trim().max(500).nullable().optional(), split,
});
const filters = z.strictObject({ category: category.optional(), from: dateTime.optional(), to: dateTime.optional(), ...pageFields })
  .refine(({ from, to }) => !from || !to || from < to, 'The start date must be earlier than the end date');
const scope = z.object({ apartmentId: resourceId });
const expenseScope = scope.extend({ expenseId: resourceId });

export const expenseRouter = Router({ mergeParams: true });

expenseRouter.get('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  response.json(await listExpenses(apartmentId, authenticatedUserId(request), filters.parse(request.query)));
});

expenseRouter.post('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  response.status(201).json(await createExpense(apartmentId, authenticatedUserId(request), input.parse(request.body)));
});

expenseRouter.get('/balances', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  response.json({ items: await getBalances(apartmentId, authenticatedUserId(request)) });
});

expenseRouter.get('/:expenseId', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  response.json(await getExpense(apartmentId, expenseId, authenticatedUserId(request)));
});

expenseRouter.delete('/:expenseId', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  await deleteExpense(apartmentId, expenseId, authenticatedUserId(request));
  response.status(204).send();
});
