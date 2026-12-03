import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { writeFileSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { connectPreviewDatabase, serverRoot } from './database.js';
import { createPlacesApp, issuePreviewToken } from './app.js';

config({ path: resolve(serverRoot, '.env.places-preview'), override: false, quiet: true });
const { prisma, database } = connectPreviewDatabase();
const secret = randomBytes(32);
const port = 4050;
const user = await prisma.user.upsert({
  where: { id: 'places_preview_operator' },
  create: {
    id: 'places_preview_operator',
    email: 'places-preview-operator@example.invalid',
    displayName: 'Local preview operator',
    passwordHash: 'disabled-no-password-login',
    role: 'ADMIN',
    mustChangePassword: false,
    tokensValidFrom: new Date(0),
  },
  update: { role: 'ADMIN', isActive: true, mustChangePassword: false },
});
const token = await issuePreviewToken(user.id, secret);
const app = createPlacesApp(prisma, secret);
const server = app.listen(port, '127.0.0.1', () => {
  const file = resolve(serverRoot, '.env.places-preview-token');
  writeFileSync(
    file,
    JSON.stringify({
      token,
      port,
      database,
      expiresAt: new Date(Date.now() + 900000).toISOString(),
    }),
    { mode: 0o600 },
  );
  chmodSync(file, 0o600);
  console.warn(`Places preview listening at http://127.0.0.1:${port}; database ${database}`);
  console.warn(
    'Local test token saved in ignored .env.places-preview-token (15 minutes). Token is never printed.',
  );
  console.warn(process.env.ORS_API_KEY?.trim() ? 'Walking provider: key configured' : 'Walking provider: add ORS_API_KEY to server/.env.places-preview');
  console.warn('Inspect via npm run places:request -- GET /api/v1/admin/places');
});
server.on('error', async () => {
  await prisma.$disconnect();
  console.error('Preview failed to start; check port 4050');
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close(() => {
      void prisma.$disconnect().then(() => process.exit(0));
    });
  });
