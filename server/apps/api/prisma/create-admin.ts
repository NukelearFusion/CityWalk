import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/password.js';
import { emailSchema, newPasswordSchema } from '../src/modules/auth/policy.js';

/**
 * Provisions a super administrator: `npm run admin:create`.
 *
 * The contract keeps administrator provisioning outside the API. The address
 * is marked verified, because the person running this vouches for it. An
 * existing account with the address is promoted and gets the new password.
 *
 * ADMIN_EMAIL and ADMIN_PASSWORD may be given in the environment; otherwise
 * both are asked for, so the password never has to appear in shell history.
 */
const prisma = new PrismaClient();
const prompt = createInterface({ input: stdin, output: stdout });

try {
  const email = emailSchema.parse(process.env.ADMIN_EMAIL ?? (await prompt.question('E-mail: ')));
  const password = newPasswordSchema.parse(
    process.env.ADMIN_PASSWORD ?? (await prompt.question('Password (12–128 characters): ')),
  );
  const data = {
    passwordHash: await hashPassword(password),
    role: 'SUPER_ADMIN' as const,
    isActive: true,
    mustChangePassword: false,
    emailVerifiedAt: new Date(),
    tokensValidFrom: new Date(),
  };
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, displayName: email.split('@')[0]!, ...data },
    update: data,
  });
  console.warn(`Super administrator ready: ${user.email}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Administrator was not created');
  process.exitCode = 1;
} finally {
  prompt.close();
  await prisma.$disconnect();
}
