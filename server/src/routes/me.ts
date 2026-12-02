import { Router } from 'express';

import { getPrisma } from '../db/client.js';
import { authenticatedUserId, requireAuthentication, unauthorized } from '../middleware/require-authentication.js';
import { publicUserFields } from '../services/auth.js';
import { memberApartmentFields } from '../services/membership-access.js';

export const meRouter = Router();

meRouter.get('/', requireAuthentication, async (request, response) => {
  const result = await getPrisma().user.findUnique({
    where: { id: authenticatedUserId(request) },
    select: {
      ...publicUserFields,
      memberships: {
        orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
        select: { apartment: { select: memberApartmentFields }, role: true, joinedAt: true },
      },
    },
  });
  if (!result) throw unauthorized();

  const { memberships, ...user } = result;
  response.json({ user, memberships });
});
