import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { serverRoot, connectPreviewDatabase } from './database.js';
import { inspectBackendReadiness } from './backend-readiness.js';

let db: PrismaClient | undefined;
try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--preview'))
    throw Error('Invalid arguments');
  const preview = args[0] === '--preview';
  const settingsFile = resolve(serverRoot, preview ? '.env.places-preview' : 'apps/api/.env');
  let settings: Record<string, string> = {};
  try {
    settings = parse(readFileSync(settingsFile));
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'))
      throw error;
  }
  const walkingConfigured = Boolean((process.env.ORS_API_KEY ?? settings.ORS_API_KEY)?.trim());
  if (preview) {
    const connection = connectPreviewDatabase();
    await connection.prisma.$disconnect();
    const url = new URL(connection.url);
    url.searchParams.set('connect_timeout', '3');
    url.searchParams.set('pool_timeout', '3');
    db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  } else {
    const raw = process.env.DATABASE_URL ?? settings.DATABASE_URL;
    if (!raw) throw Error('Missing database configuration');
    const url = new URL(raw);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw Error('PostgreSQL required');
    url.searchParams.set('connect_timeout', '3');
    url.searchParams.set('pool_timeout', '3');
    db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  }
  const result = await inspectBackendReadiness(db, walkingConfigured);
  process.stdout.write(
    JSON.stringify(
      { checkedAt: new Date().toISOString(), mode: preview ? 'preview' : 'backend', ...result },
      null,
      2,
    ) + '\n',
  );
  process.exitCode = result.status === 'ready' ? 0 : 1;
} catch {
  process.stdout.write(
    JSON.stringify({
      status: 'not_ready',
      errorCode: 'CONFIGURATION_CHECK_FAILED',
      message:
        'Check the command arguments, PostgreSQL configuration and migration files. Connection details are not printed.',
    }) + '\n',
  );
  process.exitCode = 1;
} finally {
  await db?.$disconnect();
}
