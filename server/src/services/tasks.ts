import { getPrisma } from '../db/client.js';
import type { Prisma, TaskStatus } from '../generated/prisma/client.js';
import { AppError } from '../lib/app-error.js';
import { requireApartmentRole, withApartmentWrite } from './membership-access.js';

type TaskInput = { title: string; description?: string | null; assignedToId?: string | null; dueAt?: Date | null };
type TaskUpdate = Partial<TaskInput> & { status?: TaskStatus };
const writers = ['member', 'admin'] as const;
const person = { select: { id: true, displayName: true } } as const;
const taskFields = {
  id: true, apartmentId: true, title: true, description: true, dueAt: true, completedAt: true,
  status: true, assignedTo: person, createdBy: person, createdAt: true, updatedAt: true,
} satisfies Prisma.TaskSelect;

function taskNotFound(): AppError {
  return new AppError(404, 'NOT_FOUND', 'Task not found');
}

async function checkAssignee(transaction: Prisma.TransactionClient, apartmentId: string, assignedToId?: string | null) {
  if (assignedToId && !await transaction.apartmentMember.findUnique({
    where: { apartmentId_userId: { apartmentId, userId: assignedToId } }, select: { id: true },
  })) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The assignee must belong to this apartment');
  }
}

export async function listTasks(apartmentId: string, userId: string, filter: { status?: TaskStatus; assignedToMe?: boolean }) {
  const prisma = getPrisma();
  await requireApartmentRole(prisma, apartmentId, userId);
  return prisma.task.findMany({
    where: { apartmentId, status: filter.status, assignedToId: filter.assignedToMe ? userId : undefined },
    orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
    select: taskFields,
  });
}

export function createTask(apartmentId: string, userId: string, input: TaskInput) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, writers);
    await checkAssignee(transaction, apartmentId, input.assignedToId);
    return transaction.task.create({ data: { ...input, apartmentId, createdById: userId }, select: taskFields });
  });
}

export function updateTask(apartmentId: string, taskId: string, userId: string, input: TaskUpdate) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    await requireApartmentRole(transaction, apartmentId, userId, writers);
    const existing = await transaction.task.findUnique({ where: { id: taskId, apartmentId }, select: { status: true } });
    if (!existing) throw taskNotFound();
    await checkAssignee(transaction, apartmentId, input.assignedToId);

    const data: Prisma.TaskUncheckedUpdateInput = { ...input };
    if (input.status && input.status !== existing.status) {
      data.completedAt = input.status === 'completed' ? new Date() : null;
    }
    return transaction.task.update({ where: { id: taskId, apartmentId }, data, select: taskFields });
  });
}

export function deleteTask(apartmentId: string, taskId: string, userId: string) {
  return withApartmentWrite(apartmentId, async (transaction) => {
    const role = await requireApartmentRole(transaction, apartmentId, userId, writers);
    const task = await transaction.task.findUnique({ where: { id: taskId, apartmentId }, select: { createdById: true } });
    if (!task) throw taskNotFound();
    if (role !== 'admin' && task.createdById !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the task creator or an admin can delete this task');
    }
    await transaction.task.delete({ where: { id: taskId, apartmentId }, select: { id: true } });
  });
}
