import type { Request, Response } from 'express';
import { SESSION_TRANSPORT_HEADER, type SessionTokenDto, type UserRole } from '@citywalk/shared';
import { SESSIONS } from '../config/auth-policy.js';
import { setSessionCookie } from './cookies.js';
import { logger } from './logger.js';
import { prisma } from './prisma.js';
import { createSessionToken, sessionExpiry } from './tokens.js';

/**
 * Whether the caller should get its token in the body rather than a cookie.
 *
 * Only a native app qualifies. Browsers attach an `Origin` header to every
 * cross-origin request and to every POST, so a request carrying one comes from
 * a web page, and a web page keeps its session in an httpOnly cookie that
 * scripts cannot read. Handing it a token would undo that protection.
 */
export function wantsBearer(req: Request): boolean {
  return req.get(SESSION_TRANSPORT_HEADER)?.toLowerCase() === 'bearer' && !req.get('origin');
}

/** Enough of the User-Agent to recognise the device in a list, no more. */
function shortUserAgent(req: Request): string {
  return (req.get('user-agent') ?? '').slice(0, 200);
}

/**
 * Records a new session and delivers its token: as a cookie to a browser, in
 * the response to the mobile app. Returns what the response body should carry.
 */
export async function openSession(
  req: Request,
  res: Response,
  user: { id: string; role: UserRole },
): Promise<SessionTokenDto | undefined> {
  const bearer = wantsBearer(req);
  const expiresAt = sessionExpiry();

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      transport: bearer ? 'BEARER' : 'COOKIE',
      userAgent: shortUserAgent(req),
      expiresAt,
    },
    select: { id: true },
  });

  const { token } = await createSessionToken(user, session.id, expiresAt);

  if (bearer) return { token, expiresAt: expiresAt.toISOString() };

  setSessionCookie(res, token, expiresAt);
  return undefined;
}

/** Ends one session of the given account. Returns whether there was one to end. */
export async function revokeSession(userId: string, sessionId: string): Promise<boolean> {
  const { count } = await prisma.session.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count > 0;
}

/** Ends every session of the account, optionally sparing one. */
export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}

/**
 * Notes that a session is in use. Written at most every few minutes and never
 * awaited: a failed bookkeeping write must not fail the request it rode on.
 */
export function touchSession(sessionId: string, lastSeenAt: Date): void {
  if (Date.now() - lastSeenAt.getTime() < SESSIONS.touchIntervalMs) return;

  prisma.session
    .update({ where: { id: sessionId }, data: { lastSeenAt: new Date() } })
    .catch((error: unknown) => logger.warn({ err: error }, 'Failed to update session activity'));
}

/** Drops sessions that ended long enough ago to be of no interest. */
export async function purgeOldSessions(): Promise<void> {
  const cutoff = new Date(Date.now() - SESSIONS.retentionDays * 24 * 3600 * 1000);

  await prisma.session.deleteMany({
    where: { expiresAt: { lt: cutoff } },
  });
  await prisma.session.deleteMany({
    where: { revokedAt: { lt: cutoff } },
  });
}
