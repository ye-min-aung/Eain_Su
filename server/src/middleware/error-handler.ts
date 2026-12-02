import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

import { AppError } from '../lib/app-error.js';

export function errorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError) {
    if (error.code === 'UNAUTHORIZED') response.set('WWW-Authenticate', 'Bearer');
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
    });
    return;
  }

  const isInvalidJson =
    error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed';

  if (error instanceof ZodError || isInvalidJson) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: error instanceof ZodError ? error.issues : [],
      },
    });
    return;
  }

  if (error instanceof Error && 'type' in error && error.type === 'entity.too.large') {
    response.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
    return;
  }

  // Parser and Prisma errors can contain request data or connection details.
  console.error('Unhandled request error', error instanceof Error ? error.name : typeof error);
  response.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
}
