import { Router } from 'express';
import { z } from 'zod';

import { dateTime, resourceId } from '../lib/validation.js';
import { authenticatedUserId } from '../middleware/require-authentication.js';
import { createTask, deleteTask, listTasks, updateTask } from '../services/tasks.js';

const status = z.enum(['pending', 'completed']);
const input = z.strictObject({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  assignedToId: resourceId.nullable().optional(),
  dueAt: dateTime.nullable().optional(),
  weeklyRotation: z.boolean().optional(),
});
const update = input.partial().extend({ status: status.optional() }).refine(
  (body) => Object.keys(body).length > 0, 'At least one task field is required',
);
const filters = z.strictObject({
  status: status.optional(),
  assignedToMe: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
const scope = z.object({ apartmentId: resourceId });
const taskScope = scope.extend({ taskId: resourceId });

export const taskRouter = Router({ mergeParams: true });

taskRouter.get('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const items = await listTasks(apartmentId, authenticatedUserId(request), filters.parse(request.query));
  response.json({ items });
});

taskRouter.post('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  const task = await createTask(apartmentId, authenticatedUserId(request), input.parse(request.body));
  response.status(201).json(task);
});

taskRouter.patch('/:taskId', async (request, response) => {
  const { apartmentId, taskId } = taskScope.parse(request.params);
  const task = await updateTask(apartmentId, taskId, authenticatedUserId(request), update.parse(request.body));
  response.json(task);
});

taskRouter.delete('/:taskId', async (request, response) => {
  const { apartmentId, taskId } = taskScope.parse(request.params);
  await deleteTask(apartmentId, taskId, authenticatedUserId(request));
  response.status(204).send();
});
