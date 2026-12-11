import { json, Router } from 'express';
import { z } from 'zod';

import { limitRequests } from '../middleware/rate-limit.js';
import { loginUser, logoutUser, registerUser, rotateRefreshToken } from '../services/auth.js';

const emailField = z.string().trim().toLowerCase().max(255).pipe(z.email());
const passwordField = z.string().max(128);
// Login must accept passwords created before the current 8-character minimum.
const loginInput = z.strictObject({ email: emailField, password: passwordField.min(1) });
const refreshInput = z.strictObject({ refreshToken: z.string().min(1) });
const registrationInput = z.strictObject({
  email: emailField,
  password: passwordField.refine((password) => {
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
  const parseBody = json({ limit: '8kb' });
  const fifteenMinutes = 15 * 60 * 1000;

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', limitRequests(10, fifteenMinutes), parseBody, async (request, response) => {
    const user = await registerUser(registrationInput.parse(request.body));
    response.status(201).json(user);
  });

  router.post('/login', limitRequests(10, fifteenMinutes), parseBody, async (request, response) => {
    const { email, password } = loginInput.parse(request.body);
    response.json(await loginUser(email, password, request.get('User-Agent')));
  });

  router.post('/refresh', limitRequests(60, 60 * 1000), parseBody, async (request, response) => {
    const { refreshToken } = refreshInput.parse(request.body);
    response.json(await rotateRefreshToken(refreshToken, request.get('User-Agent')));
  });

  router.post('/logout', parseBody, async (request, response) => {
    await logoutUser(refreshInput.parse(request.body).refreshToken);
    response.status(204).send();
  });

  return router;
}
