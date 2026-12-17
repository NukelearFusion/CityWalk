import type { Request } from 'express';
import { accountKey, createLimiter } from '../../middleware/rate-limit.js';

/**
 * Request limits of the contract (docs/api/openapi.yaml). Each one answers 429
 * RATE_LIMITED with Retry-After. Email-keyed limits run after validation, so
 * every syntactically valid address is counted the same way whether or not an
 * account exists.
 */

const MINUTE = 60 * 1000;
const byEmail = (req: Request) => accountKey(req.valid?.body ?? req.body) ?? 'account:none';

/** Register and resend share these buckets: both send a verification email. */
export const emailDeliveryPerMinute = createLimiter({
  windowMs: MINUTE,
  limit: 1,
  keyGenerator: byEmail,
});
export const emailDeliveryPerHour = createLimiter({
  windowMs: 60 * MINUTE,
  limit: 5,
  keyGenerator: byEmail,
});
export const emailDeliveryPerIp = createLimiter({ windowMs: 60 * MINUTE, limit: 20 });

export const verifyPerIp = createLimiter({ windowMs: MINUTE, limit: 10 });

export const loginPerEmail = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  keyGenerator: byEmail,
});
export const loginPerIp = createLimiter({ windowMs: 15 * MINUTE, limit: 30 });

/** Refresh and logout share one bucket. */
export const sessionPerIp = createLimiter({ windowMs: MINUTE, limit: 60 });

export const changePasswordPerAccount = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 5,
  keyGenerator: (req) => `user:${req.user?.id ?? 'none'}`,
});
export const changePasswordPerIp = createLimiter({ windowMs: 15 * MINUTE, limit: 30 });
