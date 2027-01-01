import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase } from './database.js';
import {
  assessSchema,
  assessMigrations,
  inspectBackendReadiness,
  migrationManifest,
  requiredSchema,
  type MigrationRow,
} from './backend-readiness.js';
const { prisma: db } = connectPreviewDatabase();
after(async () => {
  await db.$disconnect();
});
const expected = [
  { name: 'first', checksum: 'aaa' },
  { name: 'second', checksum: 'bbb' },
];
const applied = (name: string, checksum: string): MigrationRow => ({
  migration_name: name,
  checksum,
  finished_at: new Date('2027-01-01T12:00:00Z'),
  rolled_back_at: null,
});
test('readiness identifies absent tables and missing columns without reporting row data', () => {
  const columns = requiredSchema.flatMap((m) =>
    m.columns.map((c) => ({ table_name: m.table, column_name: c })),
  );
  assert.equal(assessSchema(columns).status, 'compatible');
  const changed = columns.filter(
    (c) =>
      c.table_name !== 'cities' &&
      !(c.table_name === 'places' && c.column_name === 'estimatedCostPln'),
  );
  assert.deepEqual(assessSchema(changed), {
    status: 'incomplete',
    missingTables: ['cities'],
    missingColumns: [{ table: 'places', columns: ['estimatedCostPln'] }],
  });
});
test('readiness distinguishes pending, failed, rolled-back and modified migrations', () => {
  assert.equal(
    assessMigrations(
      expected,
      expected.map((m) => applied(m.name, m.checksum)),
    ).status,
    'current',
  );
  assert.deepEqual(assessMigrations(expected, [applied('first', 'aaa')]).pending, ['second']);
  const failed: MigrationRow = {
    migration_name: 'second',
    checksum: 'bbb',
    finished_at: null,
    rolled_back_at: null,
  };
  assert.equal(assessMigrations(expected, [failed]).status, 'inconsistent');
  assert.deepEqual(
    assessMigrations(expected, [{ ...failed, rolled_back_at: new Date() }]).failed,
    [],
  );
  assert.deepEqual(assessMigrations(expected, [applied('first', 'modified')]).modified, ['first']);
  const extra = assessMigrations(expected, [
    ...expected.map((m) => applied(m.name, m.checksum)),
    applied('future', 'ccc'),
  ]);
  assert.equal(extra.status, 'current');
  assert.deepEqual(extra.additionalApplied, ['future']);
});
test('readiness manifest includes actual migration files with unique identities and checksums', () => {
  const manifest = migrationManifest();
  assert.ok(manifest.length > 0);
  assert.equal(new Set(manifest.map((m) => m.name)).size, manifest.length);
  for (const entry of manifest) assert.match(entry.checksum, /^[a-f0-9]{64}$/);
});
test('readiness reports an unavailable database without returning connection details', async () => {
  const unavailable = {
    $transaction: async () => {
      throw Error('postgresql://private-user:private-password@private-host/private-db');
    },
  } as unknown as PrismaClient;
  const result = await inspectBackendReadiness(unavailable, true, expected);
  assert.equal(result.status, 'not_ready');
  assert.equal(result.checks.database.status, 'unavailable');
  assert.equal(result.checks.migrations.status, 'not_checked');
  assert.equal(result.checks.routing.connectivity, 'not_checked');
  assert.equal(JSON.stringify(result).includes('private-'), false);
});
test('readiness reads the migrated preview database, distinguishes routing configuration and preserves data', async () => {
  const counts = async () => ({
    places: await db.place.count(),
    routes: await db.route.count(),
    history: await db.placePlanningChange.count(),
  });
  const before = await counts();
  const configured = await inspectBackendReadiness(db, true);
  assert.equal(configured.checks.database.status, 'reachable');
  assert.equal(configured.checks.schema.status, 'compatible');
  assert.equal(configured.checks.migrations.status, 'current');
  assert.equal(configured.status, 'ready');
  assert.equal(configured.capabilities.routeGeneration, true);
  assert.equal(configured.checks.routing.connectivity, 'not_checked');
  const missing = await inspectBackendReadiness(db, false);
  assert.equal(missing.status, 'not_ready');
  assert.equal(missing.checks.routing.status, 'not_configured');
  assert.equal(missing.capabilities.catalogue, true);
  assert.equal(missing.capabilities.routeGeneration, false);
  assert.deepEqual(await counts(), before);
});

test('readiness reports missing migration history instead of assuming columns mean migrations applied', async () => {
  const columns = requiredSchema.flatMap((m) =>
    m.columns.map((c) => ({ table_name: m.table, column_name: c })),
  );
  let reads = 0;
  const fake = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: async () => 0,
        $queryRaw: async (sql: TemplateStringsArray) => {
          reads++;
          return sql.join('').includes('information_schema') ? columns : [{ value: 1 }];
        },
      }),
  } as unknown as PrismaClient;
  const result = await inspectBackendReadiness(fake, true, expected);
  assert.equal(result.checks.schema.status, 'compatible');
  assert.equal(result.checks.migrations.status, 'history_missing');
  assert.equal(result.status, 'not_ready');
  assert.equal(result.capabilities.catalogue, false);
  assert.equal(reads, 2);
});
test('readiness distinguishes a reachable database from an inspection failure', async () => {
  const fake = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: async () => 0,
        $queryRaw: async (sql: TemplateStringsArray) => {
          if (sql.join('').includes('information_schema')) throw Error('private database details');
          return [{ value: 1 }];
        },
      }),
  } as unknown as PrismaClient;
  const result = await inspectBackendReadiness(fake, false, expected);
  assert.equal(result.checks.database.status, 'reachable');
  assert.equal(result.checks.schema.status, 'not_checked');
  assert.equal(result.status, 'not_ready');
  assert.equal(JSON.stringify(result).includes('private database details'), false);
});

test('readiness refuses an empty migration manifest before accessing the database', async () => {
  let accessed = false;
  const unused = {
    $transaction: async () => {
      accessed = true;
      throw Error('Unexpected database access');
    },
  } as unknown as PrismaClient;
  await assert.rejects(inspectBackendReadiness(unused, true, []), /manifest is empty/);
  assert.equal(accessed, false);
});
