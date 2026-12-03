import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import process from 'node:process';
import { parse } from 'dotenv';
import { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';

export const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export function connectPreviewDatabase() {
  const report = JSON.parse(
    readFileSync(resolve(serverRoot, '../docs/integration/places-verification.json'), 'utf8'),
  ) as { previewDatabase: string };
  const database = process.env.PLACES_PREVIEW_DATABASE ?? report.previewDatabase;
  if (!/^citywalk_places_preview_\d+$/.test(database))
    throw new Error('Only verified preview database names are allowed');
  const env = parse(readFileSync(resolve(serverRoot, 'apps/api/.env')));
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required in apps/api/.env');
  const url = new URL(env.DATABASE_URL);
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.port !== '5433' ||
    url.pathname !== '/citywalk'
  ) {
    throw new Error('Expected documented local CityWalk development connection');
  }
  url.pathname = '/' + database;
  const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  return { prisma, database, url: url.toString() };
}
