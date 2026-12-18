import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';

/**
 * Credentials of the contract authentication (docs/api/openapi.yaml).
 *
 * An access token is a 15-minute signed JWT naming the account. A refresh token
 * is an opaque random string; only its SHA-256 digest is stored, so reading the
 * sessions table does not reveal a usable credential. The two can never be
 * confused: a refresh token is not a JWT and fails signature verification.
 */

/** Signing key, shared with the Places API admin guard. */
export const accessTokenSecret = new TextEncoder().encode(env.JWT_SECRET);

const ALGORITHM = 'HS256';
/** Issuer and audience of access tokens, shared with the Places API admin guard. */
export const ACCESS_TOKEN_ISSUER = 'citywalk-access';

/** Access token lifetime, seconds (`expiresIn` in the contract). */
export const ACCESS_TOKEN_TTL_SECONDS = 900;
/** Refresh session lifetime from login, seconds. Never extended. */
export const REFRESH_TTL_SECONDS = 604800;

export interface AccessClaims {
  /** User id. */
  sub: string;
  /** Issued-at, in seconds. Compared against the account's `tokensValidFrom`. */
  issuedAt: number;
}

export async function createAccessToken(userId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(userId)
    .setIssuedAt(now)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_ISSUER)
    .setExpirationTime(now + ACCESS_TOKEN_TTL_SECONDS)
    .sign(accessTokenSecret);
}

/** Returns `null` for any invalid token; callers never need the reason. */
export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, accessTokenSecret, {
      algorithms: [ALGORITHM],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_ISSUER,
    });
    if (typeof payload.sub !== 'string' || typeof payload.iat !== 'number') return null;
    return { sub: payload.sub, issuedAt: payload.iat };
  } catch {
    return null;
  }
}

export function createRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
