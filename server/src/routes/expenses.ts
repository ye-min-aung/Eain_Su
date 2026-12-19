import { Router } from 'express';
import { z } from 'zod';

import { pageFields } from '../lib/pagination.js';
import { dateTime, resourceId } from '../lib/validation.js';
import { authenticatedUserId } from '../middleware/require-authentication.js';
import { createExpense, deleteExpense, getBalances, getExpense, listExpenses, setShareSettlement } from '../services/expenses.js';
import { attachReceipt, getReceiptUrl } from '../services/receipts.js';
import { getMonthlyReport } from '../services/monthly-reports.js';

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
const receiptInput = z.strictObject({
  image: z.string().min(4).max(950_000).base64(),
});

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
  response.json(await getBalances(apartmentId, authenticatedUserId(request)));
});

expenseRouter.get('/monthly-report', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const { month } = z.strictObject({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/) }).parse(request.query);
  response.set('Cache-Control', 'no-store');
  response.json(await getMonthlyReport(apartmentId, authenticatedUserId(request), month));
});

expenseRouter.get('/:expenseId', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  response.json(await getExpense(apartmentId, expenseId, authenticatedUserId(request)));
});

expenseRouter.post('/:expenseId/receipt', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  const { image } = receiptInput.parse(request.body);
  await attachReceipt(apartmentId, expenseId, authenticatedUserId(request), Buffer.from(image, 'base64'));
  response.status(204).send();
});

expenseRouter.get('/:expenseId/receipt', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  response.set('Cache-Control', 'no-store');
  response.json({ url: await getReceiptUrl(apartmentId, expenseId, authenticatedUserId(request)) });
});

expenseRouter.patch('/:expenseId/shares/:memberId/settlement', async (request, response) => {
  const { apartmentId, expenseId, memberId } = expenseScope.extend({ memberId: resourceId }).parse(request.params);
  const { settled } = z.strictObject({ settled: z.boolean() }).parse(request.body);
  response.json(await setShareSettlement(apartmentId, expenseId, authenticatedUserId(request), memberId, settled));
});

expenseRouter.delete('/:expenseId', async (request, response) => {
  const { apartmentId, expenseId } = expenseScope.parse(request.params);
  await deleteExpense(apartmentId, expenseId, authenticatedUserId(request));
  response.status(204).send();
});
