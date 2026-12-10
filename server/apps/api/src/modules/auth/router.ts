import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  changePasswordSchema,
  deleteAccountSchema,
  idSchema,
  loginSchema,
  registerSchema,
  resetConfirmSchema,
  resetRequestSchema,
  updateProfileSchema,
  verifyLoginSchema,
  type AuthResponse,
  type ChangePasswordInput,
  type DeleteAccountInput,
  type LoginInput,
  type LoginResponse,
  type RegisterInput,
  type ResetConfirmInput,
  type ResetRequestInput,
  type SessionDto,
  type UpdateProfileInput,
  type UserRole,
  type VerifyLoginInput,
} from '@citywalk/shared';
import type { User } from '@prisma/client';
import { PASSWORD_RESET, TWO_FACTOR } from '../../config/auth-policy.js';
import { hashDevice, maskEmail, verifyCode } from '../../lib/codes.js';
import { clearSessionCookie } from '../../lib/cookies.js';
import { HttpError } from '../../lib/http-error.js';
import { hashPassword, needsRehash, verifyPassword } from '../../lib/password.js';
import { prisma } from '../../lib/prisma.js';
import { openSession, revokeAllSessions, revokeSession } from '../../lib/sessions.js';
import { createChallengeToken, verifyChallengeToken } from '../../lib/tokens.js';
import { attachUser, requireAuth } from '../../middleware/auth.js';
import {
  accountLoginLimiter,
  accountResetLimiter,
  authLimiter,
  registerLimiter,
  resetConfirmLimiter,
  resetRequestLimiter,
} from '../../middleware/rate-limit.js';
import { validate, validated } from '../../middleware/validate.js';
import {
  assertPasswordPolicy,
  claimCodeAttempt,
  codeRecipient,
  consumeCode,
  DUMMY_HASH,
  rememberDevice,
  replacePassword,
  requiresSecondFactor,
  startLoginChallenge,
  startPasswordResetInBackground,
  toProfile,
} from './service.js';

export const authRouter: Router = Router();

/** Signs the account in on this client and builds the common response body. */
async function signIn(req: Request, res: Response, user: User): Promise<AuthResponse> {
  const session = await openSession(req, res, user);
  return { user: toProfile(user), ...(session ? { session } : {}) };
}

/**
 * Traveller registration (extends the specification, which defines no end-user
 * accounts). Always creates a `USER`; roles are never self-assigned.
 */
authRouter.post(
  '/register',
  registerLimiter,
  validate('body', registerSchema),
  async (req, res) => {
    const { email, password, displayName } = validated<typeof registerSchema>(
      req,
      'body',
    ) as RegisterInput;

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      // The address is the account name, so a collision has to be reported —
      // registration cannot hide it the way sign-in hides a wrong password.
      throw HttpError.conflict('An account with this e-mail address already exists');
    }

    const user = await prisma.user.create({
      data: {
        email,
        displayName,
        passwordHash: await hashPassword(password),
        role: 'USER',
        lastLoginAt: new Date(),
      },
    });

    res.status(201).json(await signIn(req, res, user));
  },
);

/**
 * First step of signing in (spec 4.1.21 — Admin Login).
 *
 * Travellers and administrators on a trusted device receive a session straight
 * away. Everyone else gets a challenge token and a code by e-mail.
 */
authRouter.post(
  '/login',
  authLimiter,
  accountLoginLimiter,
  validate('body', loginSchema),
  async (req, res) => {
    const { email, password, deviceId, deviceLabel } = validated<typeof loginSchema>(
      req,
      'body',
    ) as LoginInput;

    const user = await prisma.user.findUnique({ where: { email } });

    // The comparison runs even when no such account exists, against a hash that
    // matches nothing: a missing account must not answer faster than a wrong
    // password, or this endpoint becomes a user-enumeration oracle.
    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);

    if (!user || !passwordOk || !user.isActive) {
      throw HttpError.unauthorized('Invalid e-mail or password');
    }

    const deviceHash = hashDevice(deviceId);

    if (await requiresSecondFactor(user, deviceHash)) {
      const challengeId = await startLoginChallenge(user, deviceHash);

      const body: LoginResponse = {
        twoFactor: true,
        challengeToken: await createChallengeToken(user.id, challengeId, TWO_FACTOR.codeTtlMinutes),
        sentTo: maskEmail(codeRecipient(user)),
      };

      res.json(body);
      return;
    }

    // Transparently upgrade a hash produced with weaker parameters, now that the
    // plaintext is available and already verified.
    const passwordHash = needsRehash(user.passwordHash) ? await hashPassword(password) : undefined;

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), ...(passwordHash ? { passwordHash } : {}) },
    });

    await rememberDevice(user.id, deviceHash, deviceLabel ?? '');

    const body: LoginResponse = { twoFactor: false, ...(await signIn(req, res, updated)) };
    res.json(body);
  },
);

/** Second step: the six-digit code sent by e-mail. */
authRouter.post(
  '/login/verify',
  authLimiter,
  validate('body', verifyLoginSchema),
  async (req, res) => {
    const { challengeToken, code } = validated<typeof verifyLoginSchema>(
      req,
      'body',
    ) as VerifyLoginInput;

    // One message for every failure mode below: which of them occurred is not
    // something the caller should be able to distinguish.
    const invalid = () => HttpError.badRequest('The code is invalid or has expired');

    const claims = await verifyChallengeToken(challengeToken);
    if (!claims) {
      throw HttpError.unauthorized('The sign-in attempt has expired. Please start again.');
    }

    const challenge = await prisma.loginChallenge.findFirst({
      where: { id: claims.challengeId, userId: claims.sub },
    });
    if (!challenge) throw invalid();

    // A six-digit code is guessable given enough tries, so every try is counted
    // before the code is even compared.
    if (!(await claimCodeAttempt('loginChallenge', challenge.id, TWO_FACTOR.maxAttempts))) {
      throw invalid();
    }
    if (!(await verifyCode(code, challenge.codeHash))) throw invalid();
    if (!(await consumeCode('loginChallenge', challenge.id))) throw invalid();

    const user = await prisma.user.update({
      where: { id: challenge.userId },
      data: { lastLoginAt: new Date() },
    });
    if (!user.isActive) throw invalid();

    // Only ordinary administrators earn a trusted device. The super
    // administrator confirms with a code every time, however familiar the
    // machine — that is the point of the rule, not an oversight.
    if (user.role !== 'SUPER_ADMIN') {
      await rememberDevice(user.id, challenge.deviceHash, '');
    }

    const body: LoginResponse = { twoFactor: false, ...(await signIn(req, res, user)) };
    res.json(body);
  },
);

/** The signed-in account. */
authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  res.json({ user: toProfile(user) });
});

/** Changes what the account may edit about itself. */
authRouter.patch('/me', requireAuth, validate('body', updateProfileSchema), async (req, res) => {
  const { displayName } = validated<typeof updateProfileSchema>(req, 'body') as UpdateProfileInput;

  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { displayName } });
  res.json({ user: toProfile(user) });
});

/**
 * Deletes the traveller's own account with everything attached to it
 * (favourites, saved plans, sessions). Administrators are removed by the super
 * administrator instead: one of them deleting themselves by accident could
 * leave nobody able to manage the content.
 */
authRouter.delete('/me', requireAuth, validate('body', deleteAccountSchema), async (req, res) => {
  const { password } = validated<typeof deleteAccountSchema>(req, 'body') as DeleteAccountInput;
  const account = req.user!;

  if ((account.role as UserRole) !== 'USER') {
    throw HttpError.forbidden('Administrator accounts are removed by the super administrator');
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw HttpError.badRequest('The password is not correct');
  }

  await prisma.user.delete({ where: { id: user.id } });

  clearSessionCookie(res);
  res.status(204).end();
});

/**
 * Ends this session. Works without a valid session too, so a client can
 * always get rid of a cookie it no longer trusts.
 */
authRouter.post('/logout', attachUser, async (req, res) => {
  if (req.user) await revokeSession(req.user.id, req.user.sessionId);

  clearSessionCookie(res);
  res.status(204).end();
});

/** Ends every session of the account, including this one. */
authRouter.post('/logout-all', requireAuth, async (req, res) => {
  await revokeAllSessions(req.user!.id);
  await prisma.user.update({
    where: { id: req.user!.id },
    data: { tokensValidFrom: new Date() },
  });

  clearSessionCookie(res);
  res.status(204).end();
});

/** Devices and browsers the account is signed in on. */
authRouter.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.session.findMany({
    where: { userId: req.user!.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: 'desc' },
  });

  const data: SessionDto[] = sessions.map((session) => ({
    id: session.id,
    transport: session.transport,
    userAgent: session.userAgent,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    current: session.id === req.user!.sessionId,
  }));

  res.json({ data });
});

/** Signs one device out, for example a lost phone. */
authRouter.delete(
  '/sessions/:id',
  requireAuth,
  validate('params', z.object({ id: idSchema })),
  async (req, res) => {
    const { id } = validated<z.ZodObject<{ id: typeof idSchema }>>(req, 'params') as {
      id: string;
    };

    // Scoped to the caller's account: someone else's session id is simply not found.
    if (!(await revokeSession(req.user!.id, id))) throw HttpError.notFound('Session not found');

    if (id === req.user!.sessionId) clearSessionCookie(res);
    res.status(204).end();
  },
);

/**
 * Password change for the signed-in account.
 *
 * The current password is required, so a session in the wrong hands cannot be
 * used to lock the owner out.
 */
authRouter.post(
  '/password',
  requireAuth,
  validate('body', changePasswordSchema),
  async (req, res) => {
    const { currentPassword, newPassword } = validated<typeof changePasswordSchema>(
      req,
      'body',
    ) as ChangePasswordInput;

    const account = req.user!;
    assertPasswordPolicy(newPassword, account.role);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });

    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw HttpError.badRequest('The current password is not correct');
    }

    const updated = await replacePassword(user.id, newPassword);

    // The change ended every session, this one included. A fresh one keeps the
    // person who just changed their password signed in on this device.
    res.json(await signIn(req, res, updated));
  },
);

/**
 * Requests a recovery code.
 *
 * The response is identical, and equally fast, whether or not the address is
 * registered: otherwise this form would answer the question "does this person
 * have an account here".
 */
authRouter.post(
  '/reset/request',
  resetRequestLimiter,
  accountResetLimiter,
  validate('body', resetRequestSchema),
  async (req, res) => {
    const { email } = validated<typeof resetRequestSchema>(req, 'body') as ResetRequestInput;

    const user = await prisma.user.findUnique({ where: { email } });
    if (user?.isActive) startPasswordResetInBackground(user);

    res.json({ ok: true });
  },
);

/** Sets a new password using a recovery code. */
authRouter.post(
  '/reset/confirm',
  resetConfirmLimiter,
  accountLoginLimiter,
  validate('body', resetConfirmSchema),
  async (req, res) => {
    const { email, code, newPassword } = validated<typeof resetConfirmSchema>(
      req,
      'body',
    ) as ResetConfirmInput;

    const invalid = () => HttpError.badRequest('The code is invalid or has expired');

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) throw invalid();

    assertPasswordPolicy(newPassword, user.role);

    const reset = await prisma.passwordReset.findFirst({
      where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!reset) throw invalid();

    if (!(await claimCodeAttempt('passwordReset', reset.id, PASSWORD_RESET.maxAttempts))) {
      throw invalid();
    }
    if (!(await verifyCode(code, reset.codeHash))) throw invalid();
    if (!(await consumeCode('passwordReset', reset.id))) throw invalid();

    await replacePassword(user.id, newPassword);

    // Recovery does not sign anyone in: the new password has to be used, which
    // means an administrator still passes through the second step.
    res.json({ ok: true });
  },
);
