import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '@citywalk/shared';
import { SESSION_COOKIE } from '../lib/cookies.js';
import { HttpError } from '../lib/http-error.js';
import { prisma } from '../lib/prisma.js';
import { touchSession } from '../lib/sessions.js';
import { verifySessionToken } from '../lib/tokens.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  mustChangePassword: boolean;
  /** The session this request was made with. */
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** The signed-in account, present only after `requireAuth`. */
    user?: AuthenticatedUser;
  }
}

/**
 * The session token of a request: the `Authorization: Bearer` header the mobile
 * app sends, or the cookie a browser sends.
 */
function readToken(req: Request): string | null {
  const header = req.get('authorization');
  if (header) {
    const [scheme, value] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && value ? value : null;
  }

  const cookie: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof cookie === 'string' && cookie.length > 0 ? cookie : null;
}

/**
 * Resolves the session token into an account.
 *
 * The signature is checked first, then the session row and the account it
 * belongs to, in one indexed lookup. Checking the database on every request is
 * what makes signing out, "sign out everywhere" and disabling an account take
 * effect at once instead of whenever the token would have expired.
 */
async function resolveUser(req: Request): Promise<AuthenticatedUser | null> {
  const token = readToken(req);
  if (!token) return null;

  const claims = await verifySessionToken(token);
  if (!claims) return null;

  const session = await prisma.session.findUnique({
    where: { id: claims.sessionId },
    include: { user: true },
  });

  if (!session || session.userId !== claims.sub) return null;
  if (session.revokedAt || session.expiresAt.getTime() <= Date.now()) return null;

  const { user } = session;
  if (!user || !user.isActive) return null;

  // Tokens issued before the cut-off are rejected: this is what a password
  // change uses to invalidate sessions that may be in someone else's hands.
  // Compared in seconds, matching the resolution of the `iat` claim.
  if (claims.issuedAt < Math.floor(user.tokensValidFrom.getTime() / 1000)) return null;

  touchSession(session.id, session.lastSeenAt);

  // A role changed after the token was issued must take effect at once, so the
  // database value wins over the one embedded in the token.
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    sessionId: session.id,
  };
}

/** Attaches the account when signed in, and does nothing otherwise. */
export const attachUser: RequestHandler = (req, _res, next) => {
  resolveUser(req)
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(next);
};

/** Rejects the request unless the caller is signed in. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  resolveUser(req)
    .then((user) => {
      if (!user) {
        next(HttpError.unauthorized());
        return;
      }
      req.user = user;
      next();
    })
    .catch(next);
};

const ADMIN_ROLES: readonly UserRole[] = ['ADMIN', 'SUPER_ADMIN'];

function guard(check: (user: AuthenticatedUser) => boolean): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) {
      next(HttpError.unauthorized());
      return;
    }
    if (!check(user)) {
      next(HttpError.forbidden());
      return;
    }
    next();
  };
}

/**
 * Requires an administrator.
 *
 * An account still holding an initial password may not manage content: seeded
 * credentials are known to whoever set the system up, so they are good for
 * exactly one thing — signing in to replace them.
 */
export const requireAdmin: RequestHandler[] = [
  requireAuth,
  guard((user) => ADMIN_ROLES.includes(user.role) && !user.mustChangePassword),
];

/** Requires the super administrator: managing other administrators. */
export const requireSuperAdmin: RequestHandler[] = [
  requireAuth,
  guard((user) => user.role === 'SUPER_ADMIN' && !user.mustChangePassword),
];
