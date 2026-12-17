import rateLimit, { type Options } from 'express-rate-limit';
import type { ApiErrorBody } from '@citywalk/shared';
import { RATE_LIMITS } from '../config/auth-policy.js';
import { isTest } from '../config/env.js';

const body: ApiErrorBody = {
  error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
};

/**
 * Builds a limiter that answers with the standard error envelope.
 * Disabled under test, where the suite deliberately hammers the endpoints.
 */
export function createLimiter(options: Partial<Options>) {
  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, res) => {
      res.status(429).json(body);
    },
    ...options,
  });
}

/** Sign-in and code entry. */
export const authLimiter = createLimiter({
  windowMs: RATE_LIMITS.loginWindowMs,
  limit: RATE_LIMITS.loginMax,
});

/**
 * Limits keyed by the e-mail address in the body rather than by IP.
 * Requests without a usable address fall through: validation rejects them next.
 */
export function createAccountLimiter(options: { windowMs: number; limit: number }) {
  return createLimiter({
    ...options,
    skip: (req) => isTest || accountKey(req.body) === null,
    keyGenerator: (req) => accountKey(req.body)!,
  });
}

/**
 * Bucket for an account limiter. Normalised the way the address is stored, so
 * `Jan@x.pl` and ` jan@x.pl` cannot be used to get a fresh allowance.
 */
export function accountKey(body: unknown): string | null {
  const email = (body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return null;
  const normalised = email.trim().toLowerCase();
  return normalised ? `account:${normalised}` : null;
}

/** Sign-in attempts against one account, from anywhere. */
export const accountLoginLimiter = createAccountLimiter({
  windowMs: RATE_LIMITS.loginWindowMs,
  limit: RATE_LIMITS.loginPerAccountMax,
});

/** Recovery e-mails for one account. */
export const accountResetLimiter = createAccountLimiter({
  windowMs: RATE_LIMITS.loginWindowMs,
  limit: RATE_LIMITS.resetRequestPerAccountMax,
});

/** Requesting a recovery code — each request sends an e-mail. */
export const resetRequestLimiter = createLimiter({
  windowMs: RATE_LIMITS.loginWindowMs,
  limit: RATE_LIMITS.resetRequestMax,
});

/** Entering a recovery code. */
export const resetConfirmLimiter = createLimiter({
  windowMs: RATE_LIMITS.loginWindowMs,
  limit: RATE_LIMITS.resetConfirmMax,
});

/** Account creation. */
export const registerLimiter = createLimiter({
  windowMs: RATE_LIMITS.registerWindowMs,
  limit: RATE_LIMITS.registerMax,
});

/** Tryb AI — every request costs a Gemini call. */
export const aiLimiter = createLimiter({
  windowMs: RATE_LIMITS.aiWindowMs,
  limit: RATE_LIMITS.aiMax,
});

/** Tryb AI for everyone together, protecting the shared Gemini quota. */
export const aiGlobalLimiter = createLimiter({
  windowMs: RATE_LIMITS.aiWindowMs,
  limit: RATE_LIMITS.aiGlobalMax,
  keyGenerator: () => 'ai:all',
});

/** Catch-all limit applied to the whole API. */
export const generalLimiter = createLimiter({
  windowMs: RATE_LIMITS.generalWindowMs,
  limit: RATE_LIMITS.generalMax,
});
