import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';

/**
 * Input rules of the contract (docs/api/openapi.yaml).
 */

/** Trimmed and lowercased before syntax validation, as the contract requires. */
export const emailSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.string().min(3).max(254).email());

/** 12–128 characters with at least one non-whitespace one. Never trimmed. */
export const newPasswordSchema = z
  .string()
  .min(12)
  .max(128)
  .regex(/\S/, 'Must contain a non-whitespace character');

/** An existing password: the creation policy is not reapplied at login. */
export const currentPasswordSchema = z.string().min(1).max(128);

/** For handlers that receive a new password outside a validated body. */
export function assertNewPassword(password: string, path = 'newPassword'): void {
  const result = newPasswordSchema.safeParse(password);
  if (!result.success) {
    throw HttpError.badRequest(
      'Invalid request',
      result.error.issues.map((issue) => ({ path, message: issue.message })),
    );
  }
}

export const VERIFICATION = {
  codeDigits: 6,
  codeTtlMinutes: 10,
  /** Failed attempts after which the code is consumed. */
  maxAttempts: 5,
} as const;
