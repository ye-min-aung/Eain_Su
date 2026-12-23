import type { Prisma } from '../generated/prisma/client.js';

export async function lockAccount(transaction: Prisma.TransactionClient, userId: string) {
  const [account] = await transaction.$queryRaw<{ id: string; suspendedAt: Date | null; sessionVersion: number }[]>`
    SELECT id, suspended_at AS suspendedAt, session_version AS sessionVersion FROM users WHERE id = ${userId} FOR UPDATE
  `;
  return account;
}
