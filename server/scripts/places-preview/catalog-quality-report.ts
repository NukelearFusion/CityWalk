import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import {
  PrismaClient,
  Prisma,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase, serverRoot } from './database.js';
import { assertLocalMainUrl } from './reviewed-food-transfer.js';
import { inspectCatalog } from './catalog-quality.js';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--preview'))
  throw Error('Usage: npm run places:quality -- [--preview]');
function connect() {
  if (args[0] === '--preview') return connectPreviewDatabase();
  const env = parse(readFileSync(resolve(serverRoot, 'apps/api/.env')));
  if (!env.DATABASE_URL) throw Error('DATABASE_URL missing in apps/api/.env');
  assertLocalMainUrl(env.DATABASE_URL);
  return {
    prisma: new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } }),
    database: 'citywalk',
  };
}
const { prisma, database } = connect();
try {
  const report = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const places = await tx.place.findMany({
        include: { osmSource: { select: { details: true } } },
        orderBy: { id: 'asc' },
      });
      return inspectCatalog(places);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  process.stdout.write(
    JSON.stringify({ database, generatedAt: new Date().toISOString(), ...report }, null, 2) + '\n',
  );
} catch {
  process.stderr.write(
    'Catalogue quality check failed. Check the local database, connection and Places migrations. No changes were made.\n',
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
