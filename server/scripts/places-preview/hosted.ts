import { randomBytes } from 'node:crypto';
import process from 'node:process';
import console from 'node:console';
import { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { createPlacesApp } from './app.js';

/**
 * Hosted entry point (Render). Unlike start.ts it takes the database from
 * DATABASE_URL and listens on all interfaces. No admin token is ever issued:
 * the signing key is random and never stored, so admin endpoints always answer
 * 401 and only the public read/generation API is usable.
 */
const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('DATABASE_URL is required');
const port = Number(process.env.PORT ?? 4050);
const corsOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const prisma = new PrismaClient({ datasources: { db: { url } } });
const app = createPlacesApp(prisma, randomBytes(32), false, undefined, corsOrigins);
// Render terminates TLS in front of the process; rate limiting needs the client IP.
app.set('trust proxy', 1);
const server = app.listen(port, '0.0.0.0', () => {
  console.warn(`Places API listening on port ${port}`);
  console.warn(`CORS origins: ${corsOrigins.join(', ') || '(none)'}`);
  console.warn(
    process.env.ORS_API_KEY?.trim()
      ? 'Walking provider: key configured'
      : 'Walking provider: ORS_API_KEY missing, generation answers 503',
  );
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close(() => {
      void prisma.$disconnect().then(() => process.exit(0));
    });
  });
