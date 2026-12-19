import { Router } from 'express';
import { z } from 'zod';

import { authenticatedUserId, requireAuthentication } from '../middleware/require-authentication.js';
import { limitRequests } from '../middleware/rate-limit.js';
import { createApartment, getApartment, inviteCodePattern, listApartments, rotateInviteCode } from '../services/apartments.js';
import { changeMemberRole, joinApartment, listMembers, removeMember } from '../services/members.js';
import { electricityRouter } from './electricity.js';
import { expenseRouter } from './expenses.js';
import { taskRouter } from './tasks.js';
import { communityRouter } from './community.js';

const apartmentInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(255).nullable().optional(),
});
const joinInput = z.strictObject({ inviteCode: z.string().trim().toUpperCase().regex(inviteCodePattern) });
const roleInput = z.strictObject({ role: z.enum(['admin', 'member', 'guest']) });

export const apartmentRouter = Router();
apartmentRouter.use(requireAuthentication);
apartmentRouter.use('/:apartmentId/tasks', taskRouter);
apartmentRouter.use('/:apartmentId/expenses', expenseRouter);
apartmentRouter.use('/:apartmentId/electricity', electricityRouter);
apartmentRouter.use('/:apartmentId/community', communityRouter);

apartmentRouter.get('/', async (request, response) => {
  response.json({ items: await listApartments(authenticatedUserId(request)) });
});

apartmentRouter.post('/', async (request, response) => {
  const apartment = await createApartment(authenticatedUserId(request), apartmentInput.parse(request.body));
  response.status(201).json(apartment);
});

apartmentRouter.post('/join', limitRequests(10, 15 * 60 * 1000), async (request, response) => {
  const { inviteCode } = joinInput.parse(request.body);
  response.status(201).json(await joinApartment(authenticatedUserId(request), inviteCode));
});

apartmentRouter.get('/:apartmentId', async (request, response) => {
  response.json(await getApartment(request.params.apartmentId, authenticatedUserId(request)));
});

apartmentRouter.post('/:apartmentId/invite-code/rotate', async (request, response) => {
  response.json(await rotateInviteCode(request.params.apartmentId, authenticatedUserId(request)));
});

apartmentRouter.get('/:apartmentId/members', async (request, response) => {
  response.json({ items: await listMembers(request.params.apartmentId, authenticatedUserId(request)) });
});

apartmentRouter.patch('/:apartmentId/members/:userId', async (request, response) => {
  const { apartmentId, userId } = request.params;
  response.json(await changeMemberRole(apartmentId, authenticatedUserId(request), userId, roleInput.parse(request.body).role));
});

apartmentRouter.delete('/:apartmentId/members/:userId', async (request, response) => {
  const { apartmentId, userId } = request.params;
  await removeMember(apartmentId, authenticatedUserId(request), userId);
  response.status(204).send();
});
