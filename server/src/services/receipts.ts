import { createClient } from '@supabase/supabase-js';

import { env } from '../config/env.js';
import { getPrisma } from '../db/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { requireApartmentRole, withApartmentWrite } from './membership-access.js';

function receiptStorage() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Receipt storage is not configured');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, {
      ...init, signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(init?.signal ? [init.signal] : [])]),
    }) },
  }).storage.from('receipts');
}

function receiptPath(apartmentId: string, expenseId: string) {
  return `${apartmentId}/${expenseId}.jpg`;
}

export async function attachReceipt(apartmentId: string, expenseId: string, userId: string, photo: Buffer) {
  if (photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a JPEG receipt image');
  }
  const database = getPrisma();
  async function authorize(transaction: Prisma.TransactionClient) {
    const role = await requireApartmentRole(transaction, apartmentId, userId, ['admin', 'member']);
    const expense = await transaction.expense.findUnique({ where: { id: expenseId, apartmentId }, select: {
      paidById: true, createdById: true, receiptFormat: true,
    } });
    if (!expense) throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    if (role !== 'admin' && expense.paidById !== userId && expense.createdById !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot attach a receipt to this expense');
    }
    return expense;
  }
  const expense = await authorize(database);
  if (expense.receiptFormat) return;
  const storage = receiptStorage();
  const { error } = await storage.upload(receiptPath(apartmentId, expenseId), photo, {
    contentType: 'image/jpeg', upsert: false,
  });
  // A retry can complete the database update if a prior request uploaded the file.
  if (error && error.status !== 409 && error.statusCode !== '409' && error.statusCode !== 'Duplicate') {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Could not upload the receipt. Try again.');
  }
  await withApartmentWrite(apartmentId, async (transaction) => {
    await authorize(transaction);
    await transaction.expense.update({ where: { id: expenseId, apartmentId }, data: { receiptFormat: 'jpg' } });
  });
}

export async function getReceiptUrl(apartmentId: string, expenseId: string, userId: string) {
  const database = getPrisma();
  await requireApartmentRole(database, apartmentId, userId);
  const expense = await database.expense.findUnique({
    where: { id: expenseId, apartmentId }, select: { receiptFormat: true },
  });
  if (!expense?.receiptFormat) throw new AppError(404, 'NOT_FOUND', 'Receipt not found');
  const { data, error } = await receiptStorage().createSignedUrl(receiptPath(apartmentId, expenseId), 120);
  if (error || !data) throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Could not open the receipt. Try again.');
  return data.signedUrl;
}
