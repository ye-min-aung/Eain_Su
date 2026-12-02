import { json, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

import { AppError } from '../lib/app-error.js';
import { loginUser, logoutUser, registerUser, rotateRefreshToken } from '../services/auth.js';

const credentialFields = {
  email: z.string().trim().toLowerCase().max(255).pipe(z.email()),
  password: z.string().refine((password) => {
    const length = [...password].length;
    return length >= 8 && length <= 128;
  }, 'Password must contain 8 to 128 characters'),
};

const loginInput = z.strictObject(credentialFields);
const refreshInput = z.strictObject({ refreshToken: z.string().min(1) });
const registrationInput = z.strictObject({
  ...credentialFields,
  displayName: z.string().trim().min(1).refine(
    (displayName) => [...displayName].length <= 100,
    'Display name must contain at most 100 characters',
  ),
  locale: z.enum(['en', 'my']).default('en'),
});

function authRateLimit(limit: number, windowMs: number) {
  return rateLimit({
    windowMs,
    limit,
    legacyHeaders: false,
    standardHeaders: 'draft-8',
    handler: (_request, _response, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts, try again later'));
    },
  });
}

export function createAuthRouter(): Router {
  const router = Router();
  const parseBody = json({ limit: '8kb' });
  const fifteenMinutes = 15 * 60 * 1000;

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', authRateLimit(10, fifteenMinutes), parseBody, async (request, response) => {
    const user = await registerUser(registrationInput.parse(request.body));
    response.status(201).json(user);
  });

  router.post('/login', authRateLimit(10, fifteenMinutes), parseBody, async (request, response) => {
    const { email, password } = loginInput.parse(request.body);
    response.json(await loginUser(email, password, request.get('User-Agent')));
  });

  router.post('/refresh', authRateLimit(60, 60 * 1000), parseBody, async (request, response) => {
    const { refreshToken } = refreshInput.parse(request.body);
    response.json(await rotateRefreshToken(refreshToken, request.get('User-Agent')));
  });

  router.post('/logout', parseBody, async (request, response) => {
    await logoutUser(refreshInput.parse(request.body).refreshToken);
    response.status(204).send();
  });

  return router;
}
