import type { Express } from 'express';
import { env } from '../../config/env.js';
import { ACCESS_TOKEN_ISSUER, accessTokenSecret } from '../../lib/tokens.js';

/**
 * The Places API (server/scripts/places-preview): cities, categories, routes,
 * Places, route generation and their administration, as the contract describes
 * them. It is TypeScript outside this package's rootDir with its own Prisma
 * client over the same database, so it is loaded at run time (through tsx)
 * rather than compiled into dist/.
 *
 * Its admin guard accepts the access tokens issued by /auth/login.
 */
export async function loadPlacesApp(): Promise<Express> {
  const appModule = new URL('../../../../../scripts/places-preview/app.ts', import.meta.url).href;
  const clientModule = new URL(
    '../../../prisma/places-preview/generated/client/index.js',
    import.meta.url,
  ).href;

  const { createPlacesApp } = (await import(appModule)) as {
    createPlacesApp: (...args: unknown[]) => Express;
  };
  const { PrismaClient } = (await import(clientModule)) as {
    PrismaClient: new (options: unknown) => unknown;
  };

  const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  return createPlacesApp(
    db,
    accessTokenSecret,
    false,
    undefined,
    env.CORS_ORIGINS,
    ACCESS_TOKEN_ISSUER,
  );
}
