import { z } from 'zod';

export const resourceId = z.string().min(1).max(191);

export const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value)).refine(
  (value) => value.getUTCFullYear() >= 1000 && value.getUTCFullYear() <= 9999,
  'Timestamp is outside the supported range',
);
