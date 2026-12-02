import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

import { env } from '../config/env.js';

export const accessTokenLifetime = 15 * 60;

export function accessTokenKey(): Uint8Array {
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET is required to issue access tokens');
  }

  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export function issueAccessToken(userId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ type: 'access' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer('eainsu-api')
    .setAudience('eainsu-app')
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(now + accessTokenLifetime)
    .sign(accessTokenKey());
}
