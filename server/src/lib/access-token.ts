import { randomUUID } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';

import { env } from '../config/env.js';

export const accessTokenLifetime = 15 * 60;
const issuer = 'eainsu-api';
const audience = 'eainsu-app';

export function accessTokenKey(): Uint8Array {
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET is required to issue access tokens');
  }

  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export function issueAccessToken(userId: string, sessionVersion = 0): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ type: 'access', version: sessionVersion })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(now + accessTokenLifetime)
    .sign(accessTokenKey());
}

export async function readAccessToken(token: string): Promise<{ userId: string; sessionVersion: number } | null> {
  const key = accessTokenKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'], issuer, audience, typ: 'JWT',
      requiredClaims: ['sub', 'iat', 'exp', 'jti'],
      maxTokenAge: accessTokenLifetime,
    });
    const version = payload.version === undefined ? 0 : payload.version;
    if (payload.type !== 'access' || !payload.sub || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null;
    return { userId: payload.sub, sessionVersion: version };
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
