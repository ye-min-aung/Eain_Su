import { rateLimit } from 'express-rate-limit';

import { AppError } from '../lib/app-error.js';

export function limitRequests(limit: number, windowMs: number) {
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
