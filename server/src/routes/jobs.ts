import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';

import { env } from '../config/env.js';
import { getPrisma } from '../db/client.js';
import { AppError } from '../lib/app-error.js';
import { rotateWeeklyChores } from '../services/weekly-rotation.js';

const digest = (value: string) => createHash('sha256').update(value).digest();
const expected = env.CRON_SECRET ? digest(env.CRON_SECRET) : null;
const day = 24 * 60 * 60 * 1000;
export const jobsRouter = Router();

jobsRouter.post('/reminders', async (request, response) => {
  response.set('Cache-Control', 'no-store');
  const secret = request.get('x-cron-secret');
  if (!expected || !secret || !timingSafeEqual(expected, digest(secret))) {
    throw new AppError(401, 'UNAUTHORIZED', 'Job authentication failed');
  }

  const now = new Date();
  await rotateWeeklyChores(now);
  const tomorrow = new Date(now.getTime() + day);
  // An atomic, indexed insert makes overlapping ticks safe across API instances.
  const queued = await getPrisma().$executeRaw`
    INSERT IGNORE INTO task_reminders (id, apartment_id, task_id, recipient_id, due_at)
    SELECT UUID(), task.apartment_id, task.id, task.assigned_to_id, task.due_at
    FROM tasks AS task
    INNER JOIN apartment_members AS member
      ON member.apartment_id = task.apartment_id AND member.user_id = task.assigned_to_id
    WHERE task.status = 'pending' AND task.due_at >= ${now} AND task.due_at < ${tomorrow}
  `;
  response.json({ queued });
});
