import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '@citywalk/shared';
import { HttpError } from '../lib/http-error.js';
import { prisma } from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/tokens.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  mustChangePassword: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** The signed-in account, present only after `requireAuth`. */
    user?: AuthenticatedUser;
  }
}

/** The access token from `Authorization: Bearer`, the only transport in the contract. */
function readToken(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : null;
}

/**
 * Resolves the access token into an account.
 *
 * The account is read on every request, so disabling it or changing its
 * password (which moves `tokensValidFrom`) takes effect at once rather than
 * when the token would have expired.
 */
async function resolveUser(req: Request): Promise<AuthenticatedUser | null> {
  const token = readToken(req);
  if (!token) return null;

  const claims = await verifyAccessToken(token);
  if (!claims) return null;

  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || !user.isActive || !user.emailVerifiedAt) return null;

  // Compared in seconds, matching the resolution of the `iat` claim.
  if (claims.issuedAt < Math.floor(user.tokensValidFrom.getTime() / 1000)) return null;

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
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
