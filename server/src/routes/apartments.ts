import { Router } from 'express';
import { z } from 'zod';

import { authenticatedUserId, requireAuthentication } from '../middleware/require-authentication.js';
import { createApartment, getApartment, listApartments, rotateInviteCode } from '../services/apartments.js';

const apartmentInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(255).nullable().optional(),
});

export const apartmentRouter = Router();
apartmentRouter.use(requireAuthentication);

apartmentRouter.get('/', async (request, response) => {
  response.json({ items: await listApartments(authenticatedUserId(request)) });
});

apartmentRouter.post('/', async (request, response) => {
  const apartment = await createApartment(authenticatedUserId(request), apartmentInput.parse(request.body));
  response.status(201).json(apartment);
});

apartmentRouter.get('/:apartmentId', async (request, response) => {
  response.json(await getApartment(request.params.apartmentId, authenticatedUserId(request)));
});

apartmentRouter.post('/:apartmentId/invite-code/rotate', async (request, response) => {
  response.json(await rotateInviteCode(request.params.apartmentId, authenticatedUserId(request)));
});
