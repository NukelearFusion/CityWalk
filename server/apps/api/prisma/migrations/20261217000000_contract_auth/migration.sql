-- Contract authentication (docs/api/openapi.yaml): e-mail verification codes
-- and opaque refresh sessions.

-- AlterTable
ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "verificationCodeHash" TEXT,
ADD COLUMN "verificationExpiresAt" TIMESTAMP(3),
ADD COLUMN "verificationAttempts" INTEGER NOT NULL DEFAULT 0;

-- Accounts created before verification existed (seeded administrators) keep
-- signing in.
UPDATE "users" SET "emailVerifiedAt" = "createdAt";

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "refreshTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "sessions_refreshTokenHash_key" ON "sessions"("refreshTokenHash");
