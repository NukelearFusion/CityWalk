import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  PrismaClient,
  type Prisma,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase, serverRoot } from './database.js';
import {
  assertLocalMainUrl,
  readReviewed,
  planTransfer,
  applyLocalMain,
  inventory,
  digest,
  reviewedIdentities,
} from './reviewed-food-transfer.js';
if (process.argv.slice(2).join(' ') !== '--apply-local-main')
  throw Error('Explicit --apply-local-main flag required');
const source = connectPreviewDatabase();
const destination = new URL(source.url);
destination.pathname = '/citywalk';
assertLocalMainUrl(destination.toString());
const target = new PrismaClient({ datasources: { db: { url: destination.toString() } } });
const reportFile = resolve(
  serverRoot,
  '../docs/integration/reviewed-food-transfer-apply-verification.json',
);
const approved = JSON.parse(
  readFileSync(
    resolve(serverRoot, '../docs/integration/reviewed-food-transfer-rehearsal-verification.json'),
    'utf8',
  ),
);
const report: Record<string, unknown> = {
  destination: { database: 'citywalk', host: destination.hostname, port: destination.port },
  sourceDatabase: source.database,
  status: 'preflight',
  startedAt: new Date().toISOString(),
};
function save() {
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
}
async function publicSnapshot(db: Prisma.TransactionClient | PrismaClient) {
  const result: Record<string, Prisma.JsonValue[]> = {};
  for (const table of ['cities', 'routes', 'route_stops', 'route_images']) {
    const rows = await db.$queryRawUnsafe<{ row: Prisma.JsonValue }[]>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY t.id`,
    );
    result[table] = rows.map((r) => r.row);
  }
  return result;
}
function legacyProjection(
  after: Record<string, Prisma.JsonValue[]>,
  before: Record<string, Prisma.JsonValue[]>,
) {
  const result = JSON.parse(JSON.stringify(after));
  for (const [table, column] of [
    ['routes', 'walkingSnapshot'],
    ['route_stops', 'placeId'],
  ]) {
    for (let i = 0; i < result[table!].length; i++) {
      if (!(column! in (before[table!]![i] as object))) delete result[table!][i][column!];
    }
  }
  return result;
}
try {
  const bundles = await source.prisma.$transaction((tx) => readReviewed(tx), {
    isolationLevel: 'RepeatableRead',
  });
  if (
    approved.targetDatabase !== 'citywalk' ||
    approved.sourceDatabase !== source.database ||
    !approved.rehearsalValidated?.allTenFieldsAndSourcesAndHistoryMatch ||
    !approved.rehearsalValidated?.legacyCataloguePreserved ||
    !approved.rehearsalValidated?.demoRestartDoesNotReenableDuplicates
  )
    throw Error('Successful approved rehearsal is required');
  if (digest(approved.sourceSnapshot) !== digest(bundles))
    throw Error('Reviewed source changed after rehearsal; compare again before main apply');
  const before = await target.$transaction((tx) => publicSnapshot(tx), {
    isolationLevel: 'RepeatableRead',
  });
  const comparableBefore = JSON.parse(JSON.stringify(before));
  // Allow a safe retry after additive Places migrations while still comparing every legacy value.
  if (approved.mainCatalogue?.missingTables?.includes('places')) {
    for (const row of comparableBefore.routes) delete row.walkingSnapshot;
    for (const row of comparableBefore.route_stops) delete row.placeId;
  }
  if (digest(comparableBefore) !== approved.mainPublicFingerprintBefore)
    throw Error('Main public catalogue changed after the approved rehearsal');
  report.sourceSnapshot = bundles;
  report.publicBefore = before;
  report.publicBeforeDigest = digest(before);
  report.inventoryBefore = await inventory(target);
  const backupDir = resolve(serverRoot, '../_backup');
  mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const backupFile = resolve(backupDir, 'citywalk-before-reviewed-food-' + Date.now() + '.dump');
  const dump = execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'pg_dump',
      '-U',
      'citywalk',
      '-d',
      'citywalk',
      '--format=custom',
    ],
    { cwd: serverRoot, maxBuffer: 100 * 1024 * 1024, timeout: 120000 },
  );
  if (dump.subarray(0, 5).toString() !== 'PGDMP') throw Error('Invalid PostgreSQL backup');
  writeFileSync(backupFile, dump, { mode: 0o600 });
  const contents = execFileSync(
    'docker',
    ['compose', 'exec', '-T', 'postgres', 'pg_restore', '--list'],
    { cwd: serverRoot, input: dump, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 30000 },
  );
  if (!contents.includes('TABLE public cities') || !contents.includes('TABLE public route_stops'))
    throw Error('Backup catalogue incomplete');
  report.backup = {
    path: backupFile,
    bytes: dump.length,
    sha256: createHash('sha256').update(dump).digest('hex'),
    format: 'PostgreSQL custom',
    listVerified: true,
  };
  report.status = 'backed-up';
  save();
  const deploy = execFileSync(
    process.execPath,
    [
      resolve(serverRoot, 'node_modules/prisma/build/index.js'),
      'migrate',
      'deploy',
      '--schema',
      'apps/api/prisma/places-preview/schema.prisma',
    ],
    {
      cwd: serverRoot,
      env: { ...process.env, DATABASE_URL: destination.toString() },
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: 120000,
    },
  );
  report.migrationOutput = deploy;
  report.status = 'migrated';
  save();
  const afterMigration = await publicSnapshot(target);
  if (digest(legacyProjection(afterMigration, before)) !== digest(before))
    throw Error('Legacy public catalogue changed during migrations');
  if (digest(await readReviewed(source.prisma)) !== digest(bundles))
    throw Error('Reviewed source changed during migration; transfer stopped');
  const plan = await planTransfer(target, bundles);
  report.plan = plan;
  save();
  if (plan.blockers.length) throw Error('Transfer blocked: ' + plan.blockers.join('; '));
  report.firstRun = await applyLocalMain(target, bundles, plan.fingerprint, destination.toString());
  report.status = 'transferred';
  save();
  const copied = await readReviewed(target);
  if (digest(copied) !== digest(bundles))
    throw Error('Transferred fields, provenance or history mismatch');
  const repeatPlan = await planTransfer(target, bundles);
  report.secondRun = await applyLocalMain(
    target,
    bundles,
    repeatPlan.fingerprint,
    destination.toString(),
  );
  const after = await publicSnapshot(target);
  if (digest(legacyProjection(after, before)) !== digest(before))
    throw Error('Legacy public catalogue changed during transfer');
  const available = await target.place.findMany({
    where: { city: { slug: 'poznan' }, isAvailable: true },
    select: { id: true, provider: true, providerPlaceId: true, name: true },
  });
  const identities = available.filter(
    (p) => p.provider === 'openstreetmap' && reviewedIdentities.includes(p.providerPlaceId ?? ''),
  );
  if (identities.length !== 10 || new Set(identities.map((p) => p.providerPlaceId)).size !== 10)
    throw Error('Expected exactly ten unique reviewed venues');
  report.validation = {
    reviewedCount: 10,
    sourceHistoryCount: bundles.reduce((n, b) => n + b.history.length, 0),
    allFieldsSourcesAndHistoryMatch: true,
    legacyCataloguePreserved: true,
    sourceUnchanged: digest(await readReviewed(source.prisma)) === digest(bundles),
    availablePoznan: available.length,
    missingScheduleNames: copied
      .filter((b) => !(b.source.details as Record<string, unknown>).openingSchedule)
      .map((b) => b.place.name),
  };
  if (!(report.validation as { sourceUnchanged: boolean }).sourceUnchanged)
    throw Error('Source changed during verification');
  report.status = 'complete';
  report.completedAt = new Date().toISOString();
  save();
  console.warn(
    JSON.stringify(
      {
        reportFile,
        status: report.status,
        backup: report.backup,
        firstRun: report.firstRun,
        secondRun: report.secondRun,
        validation: report.validation,
      },
      null,
      2,
    ),
  );
} catch (error) {
  report.status = 'failed';
  report.error = error instanceof Error ? error.message : 'Transfer failed';
  save();
  console.error(report.error);
  process.exitCode = 1;
} finally {
  await source.prisma.$disconnect();
  await target.$disconnect();
}
