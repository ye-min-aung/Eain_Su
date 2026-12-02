import type { NextFunction, Request, Response } from 'express';

import { readAccessToken } from '../lib/access-token.js';
import { AppError } from '../lib/app-error.js';

declare module 'express-serve-static-core' {
  interface Request {
    authenticatedUserId?: string;
  }
}

export function unauthorized(): AppError {
  return new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
}

export async function requireAuthentication(request: Request, response: Response, next: NextFunction) {
  response.set('Cache-Control', 'no-store');
  const token = /^Bearer +([^\s,]+)$/i.exec(request.get('Authorization') ?? '')?.[1];
  const userId = token ? await readAccessToken(token) : null;
  if (!userId) throw unauthorized();

  request.authenticatedUserId = userId;
  next();
}

export function authenticatedUserId(request: Request): string {
  if (!request.authenticatedUserId) throw unauthorized();
  return request.authenticatedUserId;
}
