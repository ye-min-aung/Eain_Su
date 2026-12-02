import { AppError } from '../lib/app-error.js';

export type Split =
  | { mode: 'equal'; memberIds: string[] }
  | { mode: 'custom'; shares: { userId: string; amountMmk: number }[] };

function invalidSplit(message: string): never {
  throw new AppError(400, 'VALIDATION_ERROR', message);
}

export function expenseShares(amountMmk: bigint, payerId: string, split: Split) {
  const memberIds = split.mode === 'equal' ? split.memberIds : split.shares.map(({ userId }) => userId);
  if (memberIds.length === 0 || new Set(memberIds).size !== memberIds.length) {
    invalidSplit('Each participant must appear once');
  }

  if (split.mode === 'custom') {
    const shares = split.shares.map(({ userId, amountMmk }) => ({ userId, amountMmk: BigInt(amountMmk) }));
    if (shares.reduce((total, share) => total + share.amountMmk, 0n) !== amountMmk) {
      invalidSplit('Custom shares must add up to the expense total');
    }
    return shares;
  }

  if (!memberIds.includes(payerId)) invalidSplit('The payer must be included in an equal split');
  const count = BigInt(memberIds.length);
  const share = amountMmk / count;
  const remainder = amountMmk % count;
  if (share === 0n) invalidSplit('Each participant must owe at least one kyat');

  return memberIds.map((userId) => ({ userId, amountMmk: userId === payerId ? share + remainder : share }));
}
