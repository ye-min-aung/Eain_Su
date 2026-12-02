import { json, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

import { AppError } from '../lib/app-error.js';
import { registerUser } from '../services/auth.js';

const registrationInput = z.strictObject({
  email: z.string().trim().toLowerCase().max(255).pipe(z.email()),
  password: z.string().refine((password) => {
    const length = [...password].length;
    return length >= 8 && length <= 128;
  }, 'Password must contain 8 to 128 characters'),
  displayName: z.string().trim().min(1).refine(
    (displayName) => [...displayName].length <= 100,
    'Display name must contain at most 100 characters',
  ),
  locale: z.enum(['en', 'my']).default('en'),
});

export function createAuthRouter(): Router {
  const router = Router();
  const registrationLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    legacyHeaders: false,
    standardHeaders: 'draft-8',
    handler: (_request, _response, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts, try again later'));
    },
  });

  router.post('/register', registrationLimit, json({ limit: '8kb' }), async (request, response) => {
    const user = await registerUser(registrationInput.parse(request.body));
    response.set('Cache-Control', 'no-store').status(201).json(user);
  });

  return router;
}
