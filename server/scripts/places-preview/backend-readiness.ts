import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import {
  Prisma,
  type PrismaClient,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';

export type Column = { table_name: string; column_name: string };
export type MigrationFile = { name: string; checksum: string };
export type MigrationRow = {
  migration_name: string;
  checksum: string;
  finished_at: Date | null;
  rolled_back_at: Date | null;
};
export const requiredSchema = Prisma.dmmf.datamodel.models.map((model) => ({
  table: model.dbName ?? model.name,
  columns: model.fields
    .filter((field) => field.kind !== 'object')
    .map((field) => field.dbName ?? field.name),
}));
export function migrationManifest(): MigrationFile[] {
  const directory = new URL('../../apps/api/prisma/places-preview/migrations/', import.meta.url);
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      checksum: createHash('sha256')
        .update(readFileSync(new URL(entry.name + '/migration.sql', directory)))
        .digest('hex'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function assessSchema(columns: Column[]) {
  const tables = new Map<string, Set<string>>();
  for (const c of columns) {
    if (!tables.has(c.table_name)) tables.set(c.table_name, new Set());
    tables.get(c.table_name)!.add(c.column_name);
  }
  const missingTables = requiredSchema.filter((m) => !tables.has(m.table)).map((m) => m.table);
  const missingColumns = requiredSchema
    .filter((m) => tables.has(m.table))
    .map((m) => ({
      table: m.table,
      columns: m.columns.filter((c) => !tables.get(m.table)!.has(c)),
    }))
    .filter((m) => m.columns.length);
  return {
    status:
      missingTables.length || missingColumns.length
        ? ('incomplete' as const)
        : ('compatible' as const),
    missingTables,
    missingColumns,
  };
}
export function assessMigrations(expected: MigrationFile[], rows: MigrationRow[]) {
  const applied = rows.filter((r) => r.finished_at && !r.rolled_back_at);
  const failed = [
    ...new Set(
      rows.filter((r) => !r.finished_at && !r.rolled_back_at).map((r) => r.migration_name),
    ),
  ].sort();
  const pending = expected
    .filter((m) => !applied.some((r) => r.migration_name === m.name))
    .map((m) => m.name);
  const modified = expected
    .filter((m) => applied.some((r) => r.migration_name === m.name && r.checksum !== m.checksum))
    .map((m) => m.name);
  const additionalApplied = [
    ...new Set(
      applied
        .filter((r) => !expected.some((m) => m.name === r.migration_name))
        .map((r) => r.migration_name),
    ),
  ].sort();
  return {
    status:
      failed.length || modified.length
        ? ('inconsistent' as const)
        : pending.length
          ? ('pending' as const)
          : ('current' as const),
    pending,
    failed,
    modified,
    additionalApplied,
  };
}
export async function inspectBackendReadiness(
  db: PrismaClient,
  walkingConfigured: boolean,
  expected = migrationManifest(),
) {
  if (!expected.length) throw Error('Migration manifest is empty');
  const routing = {
    status: walkingConfigured ? ('configured' as const) : ('not_configured' as const),
    connectivity: 'not_checked' as const,
  };
  let reachable = false;
  try {
    const checks = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$queryRaw`SELECT 1`;
        reachable = true;
        const columns = await tx.$queryRaw<
          Column[]
        >`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position`;
        const schema = assessSchema(columns);
        const historyFields = new Set(
          columns.filter((c) => c.table_name === '_prisma_migrations').map((c) => c.column_name),
        );
        const historyReady = ['migration_name', 'checksum', 'finished_at', 'rolled_back_at'].every(
          (c) => historyFields.has(c),
        );
        const migrations = historyReady
          ? assessMigrations(
              expected,
              await tx.$queryRaw<
                MigrationRow[]
              >`SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations`,
            )
          : {
              status: 'history_missing' as const,
              pending: expected.map((m) => m.name),
              failed: [],
              modified: [],
              additionalApplied: [],
            };
        return { database: { status: 'reachable' as const }, schema, migrations, routing };
      },
      { isolationLevel: 'RepeatableRead', maxWait: 3000, timeout: 5000 },
    );
    const catalogue =
      checks.schema.status === 'compatible' && checks.migrations.status === 'current';
    return {
      status: catalogue && walkingConfigured ? ('ready' as const) : ('not_ready' as const),
      checks,
      capabilities: { catalogue, routeGeneration: catalogue && walkingConfigured },
    };
  } catch {
    return {
      status: 'not_ready' as const,
      checks: {
        database: { status: reachable ? ('reachable' as const) : ('unavailable' as const) },
        schema: { status: 'not_checked' as const },
        migrations: { status: 'not_checked' as const },
        routing,
      },
      capabilities: { catalogue: false, routeGeneration: false },
      errorCode: 'DATABASE_CHECK_FAILED' as const,
    };
  }
}
