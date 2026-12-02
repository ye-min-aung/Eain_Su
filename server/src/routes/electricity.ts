import { Router } from 'express';
import { z } from 'zod';

import { pageFields } from '../lib/pagination.js';
import { resourceId } from '../lib/validation.js';
import { authenticatedUserId } from '../middleware/require-authentication.js';
import { appendElectricity, getElectricity } from '../services/electricity.js';

const scope = z.object({ apartmentId: resourceId });
const filters = z.strictObject(pageFields);
const input = z.strictObject({ status: z.enum(['online', 'offline']), note: z.string().trim().max(500).nullable().optional() });

export const electricityRouter = Router({ mergeParams: true });

electricityRouter.get('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  response.json(await getElectricity(apartmentId, authenticatedUserId(request), filters.parse(request.query)));
});

electricityRouter.post('/', async (request, response) => {
  const { apartmentId } = scope.parse(request.params);
  response.status(201).json(await appendElectricity(apartmentId, authenticatedUserId(request), input.parse(request.body)));
});
