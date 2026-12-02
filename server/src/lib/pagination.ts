import { z } from 'zod';

import { AppError } from './app-error.js';
import { dateTime, resourceId } from './validation.js';

const cursorValue = z.tuple([dateTime, resourceId]);
export const pageFields = {
  limit: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.int().min(1).max(100)).optional(),
  cursor: z.string().min(1).max(512).regex(/^[A-Za-z0-9_-]+$/).optional(),
};

export function readCursor(cursor?: string): { time: Date; id: string } | undefined {
  if (!cursor) return undefined;

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor');
  }
  const result = cursorValue.safeParse(decoded);
  if (!result.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor');

  const [time, id] = result.data;
  return { time, id };
}

export function buildPage<T extends { id: string }>(rows: T[], limit: number, timestamp: (row: T) => Date) {
  const items = rows.slice(0, limit);
  const last = rows.length > limit ? items.at(-1) : undefined;
  const nextCursor = last ? Buffer.from(JSON.stringify([timestamp(last).toISOString(), last.id])).toString('base64url') : null;
  return { items, nextCursor };
}
