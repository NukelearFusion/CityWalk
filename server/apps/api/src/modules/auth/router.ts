import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { Prisma, type User } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { logger } from '../../lib/logger.js';
import { sendMail } from '../../lib/mailer.js';
import { prisma } from '../../lib/prisma.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { generateCode, hashCode, verifyCode } from '../../lib/codes.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TTL_SECONDS,
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} from '../../lib/tokens.js';
import { requireAuth } from '../../middleware/auth.js';
import { validate, validated } from '../../middleware/validate.js';
import {
  changePasswordPerAccount,
  changePasswordPerIp,
  emailDeliveryPerHour,
  emailDeliveryPerIp,
  emailDeliveryPerMinute,
  loginPerEmail,
  loginPerIp,
  sessionPerIp,
  verifyPerIp,
} from './limits.js';
import { VERIFICATION, currentPasswordSchema, emailSchema, newPasswordSchema } from './policy.js';

/**
 * Authentication exactly as docs/api/openapi.yaml describes it:
 * register → verify-email → login → refresh / logout / change-password, and
 * `/user/me`. Bearer tokens only; no cookies, second factor or profile editing.
 */

const registerBody = z.object({ email: emailSchema, password: newPasswordSchema }).strict();
const loginBody = z.object({ email: emailSchema, password: currentPasswordSchema }).strict();
const verifyBody = z
  .object({ email: emailSchema, code: z.string().regex(/^[0-9]{6}$/, 'Six digits') })
  .strict();
const resendBody = z.object({ email: emailSchema }).strict();
const refreshBody = z.object({ refreshToken: z.string().min(1).max(4096) }).strict();
const changePasswordBody = z
  .object({ currentPassword: currentPasswordSchema, newPassword: newPasswordSchema })
  .strict();
const emptyQuery = z.object({}).strict();

/** Every auth and `/user/me` response, errors included, must not be cached. */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Compared against when the account does not exist, so timing reveals nothing. */
const DUMMY_HASH = await hashPassword('dummy-password-for-timing');

const invalidCode = () =>
  new HttpError(400, 'INVALID_VERIFICATION_CODE', 'Verification code is invalid or expired');

/** Issues the latest code (older ones stop working) and e-mails it. */
async function sendVerificationCode(user: Pick<User, 'id' | 'email'>): Promise<void> {
  const code = generateCode(VERIFICATION.codeDigits);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      verificationCodeHash: await hashCode(code),
      verificationExpiresAt: new Date(Date.now() + VERIFICATION.codeTtlMinutes * 60 * 1000),
      verificationAttempts: 0,
    },
  });
  // Not awaited: the generic 202 never depends on delivery, and a slow mail
  // server must neither delay it nor reveal by timing that the account exists.
  sendMail({
    to: user.email,
    subject: 'CityWalk — kod weryfikacyjny',
    text: `Twój kod weryfikacyjny CityWalk: ${code}\n\nKod jest ważny ${VERIFICATION.codeTtlMinutes} minut.`,
  }).catch((error: unknown) => {
    logger.error({ err: error }, 'Verification email could not be sent');
  });
}

const accepted = { data: { verificationRequired: true } } as const;

export const authRouter = Router();
authRouter.use(noStore);

authRouter.post(
  '/register',
  validate('body', registerBody),
  emailDeliveryPerIp,
  emailDeliveryPerMinute,
  emailDeliveryPerHour,
  async (req, res) => {
    const { email, password } = validated<typeof registerBody>(req, 'body');
    const passwordHash = await hashPassword(password);
    const existing = await prisma.user.findUnique({ where: { email } });
    // An existing account is never overwritten and gets no implicit resend.
    if (!existing) {
      try {
        const user = await prisma.user.create({
          data: { email, passwordHash, displayName: email.split('@')[0]!, role: 'USER' },
        });
        await sendVerificationCode(user);
      } catch (error) {
        // A concurrent registration of the same address: same generic answer.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
          throw error;
      }
    }
    res.status(202).json(accepted);
  },
);

authRouter.post(
  '/resend-verification',
  validate('body', resendBody),
  emailDeliveryPerIp,
  emailDeliveryPerMinute,
  emailDeliveryPerHour,
  async (req, res) => {
    const { email } = validated<typeof resendBody>(req, 'body');
    const user = await prisma.user.findUnique({ where: { email } });
    if (user && user.isActive && !user.emailVerifiedAt) await sendVerificationCode(user);
    res.status(202).json(accepted);
  },
);

authRouter.post('/verify-email', validate('body', verifyBody), verifyPerIp, async (req, res) => {
  const { email, code } = validated<typeof verifyBody>(req, 'body');
  const user = await prisma.user.findUnique({ where: { email } });
  if (
    !user ||
    user.emailVerifiedAt ||
    !user.verificationCodeHash ||
    !user.verificationExpiresAt ||
    user.verificationExpiresAt.getTime() <= Date.now()
  )
    throw invalidCode();

  // Claim an attempt atomically, so parallel guesses cannot exceed the limit.
  const claimed = await prisma.user.updateMany({
    where: {
      id: user.id,
      verificationCodeHash: user.verificationCodeHash,
      verificationAttempts: { lt: VERIFICATION.maxAttempts },
    },
    data: { verificationAttempts: { increment: 1 } },
  });
  if (claimed.count === 0 || !(await verifyCode(code, user.verificationCodeHash)))
    throw invalidCode();

  const consumed = await prisma.user.updateMany({
    where: { id: user.id, verificationCodeHash: user.verificationCodeHash },
    data: {
      emailVerifiedAt: new Date(),
      verificationCodeHash: null,
      verificationExpiresAt: null,
      verificationAttempts: 0,
    },
  });
  if (consumed.count === 0) throw invalidCode();
  res.json({ data: { emailVerified: true } });
});

authRouter.post(
  '/login',
  validate('body', loginBody),
  loginPerIp,
  loginPerEmail,
  async (req, res) => {
    const { email, password } = validated<typeof loginBody>(req, 'body');
    const user = await prisma.user.findUnique({ where: { email } });
    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !passwordOk || !user.isActive) throw HttpError.unauthorized('Invalid credentials');
    // Disclosed only after a correct password.
    if (!user.emailVerifiedAt)
      throw new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email before logging in');

    const refreshToken = createRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);
    await prisma.session.create({
      data: {
        userId: user.id,
        transport: 'BEARER',
        userAgent: (req.get('user-agent') ?? '').slice(0, 200),
        expiresAt: refreshExpiresAt,
        refreshTokenHash: hashRefreshToken(refreshToken),
      },
    });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    res.json({
      data: {
        accessToken: await createAccessToken(user.id),
        refreshToken,
        tokenType: 'Bearer',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        refreshExpiresAt: refreshExpiresAt.toISOString(),
      },
    });
  },
);

authRouter.post('/refresh', validate('body', refreshBody), sessionPerIp, async (req, res) => {
  const { refreshToken } = validated<typeof refreshBody>(req, 'body');
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: hashRefreshToken(refreshToken) },
    include: { user: true },
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.user.isActive ||
    !session.user.emailVerifiedAt
  )
    throw HttpError.unauthorized();

  // Same refresh token and original expiry: no rotation, no sliding.
  res.json({
    data: {
      accessToken: await createAccessToken(session.userId),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresAt: session.expiresAt.toISOString(),
    },
  });
});

authRouter.post('/logout', validate('body', refreshBody), sessionPerIp, async (req, res) => {
  const { refreshToken } = validated<typeof refreshBody>(req, 'body');
  // Unknown, expired and already revoked tokens are successful no-ops.
  await prisma.session.updateMany({
    where: { refreshTokenHash: hashRefreshToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
  res.status(204).end();
});

authRouter.post(
  '/change-password',
  requireAuth,
  validate('body', changePasswordBody),
  changePasswordPerIp,
  changePasswordPerAccount,
  async (req, res) => {
    const { currentPassword, newPassword } = validated<typeof changePasswordBody>(req, 'body');
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!(await verifyPassword(currentPassword, user.passwordHash)))
      throw new HttpError(400, 'CURRENT_PASSWORD_INVALID', 'Current password is incorrect');
    if (newPassword === currentPassword)
      throw HttpError.badRequest('Invalid request', [
        { path: 'newPassword', message: 'Must differ from the current password' },
      ]);

    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(newPassword),
          mustChangePassword: false,
          // Rounded up to the next second: every access token issued until now,
          // the caller's included, carries an earlier `iat` and stops working.
          tokensValidFrom: new Date(Math.ceil(now.getTime() / 1000) * 1000),
        },
      }),
      prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    res.status(204).end();
  },
);

export const userRouter = Router();
userRouter.use(noStore);

userRouter.get('/me', requireAuth, validate('query', emptyQuery), (req, res) => {
  const user = req.user!;
  res.json({
    data: {
      id: user.id,
      email: user.email,
      emailVerified: true,
      role: user.role === 'ADMIN' || user.role === 'SUPER_ADMIN' ? 'admin' : 'user',
    },
  });
});
