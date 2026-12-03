import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { dirname, resolve } from 'node:path';
import { parse } from 'dotenv';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = resolve(root, 'apps/api');
const preview = resolve(api, 'prisma/places-preview');
const cli = resolve(root, 'node_modules/prisma/build/index.js');
const envFile = parse(readFileSync(resolve(api, '.env')));
const source = new URL(envFile.DATABASE_URL);
assert.ok(['localhost', '127.0.0.1'].includes(source.hostname), 'Local development database only');
assert.equal(source.port, '5433', 'Use the documented local Compose port');
assert.equal(source.pathname, '/citywalk', 'Expected local CityWalk development database');
const name = `citywalk_places_preview_${Date.now()}`;
const rollbackName = `${name}_rollback`;
for (const value of [name, rollbackName])
  assert.match(value, /^citywalk_places_preview_[0-9]+(_rollback)?$/);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0)
    throw new Error(`${command} failed: ${result.stderr || result.stdout || result.error}`);
  return result.stdout;
}
function sql(database, query) {
  return run(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-X',
      '-U',
      'citywalk',
      '-d',
      database,
      '-v',
      'ON_ERROR_STOP=1',
      '-A',
      '-t',
    ],
    { input: query },
  );
}
function url(database) {
  const copy = new URL(source);
  copy.pathname = '/' + database;
  return copy.toString();
}
function deploy(database, schema) {
  run(process.execPath, [cli, 'migrate', 'deploy', '--schema', schema], {
    env: { ...process.env, DATABASE_URL: url(database) },
  });
}
function fingerprint(database) {
  return sql(
    database,
    `SELECT jsonb_build_object(
    'cities', (SELECT md5(COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.id)::text,'[]')) FROM cities c),
    'routes', (SELECT md5(COALESCE(jsonb_agg(to_jsonb(r)-'walkingSnapshot' ORDER BY r.id)::text,'[]')) FROM routes r),
    'stops', (SELECT md5(COALESCE(jsonb_agg(to_jsonb(s)-'placeId' ORDER BY s.id)::text,'[]')) FROM route_stops s)
  );`,
  ).trim();
}
const originalFingerprint = fingerprint('citywalk');
// Copy only public content, not accounts, passwords, sessions or favourites.
const snapshot = run('docker', [
  'compose',
  'exec',
  '-T',
  'postgres',
  'pg_dump',
  '-U',
  'citywalk',
  '-d',
  'citywalk',
  '--data-only',
  '--column-inserts',
  '--no-owner',
  '--no-privileges',
  '--table=cities',
  '--table=routes',
  '--table=route_stops',
]);
for (const database of [name, rollbackName]) {
  run('docker', ['compose', 'exec', '-T', 'postgres', 'createdb', '-U', 'citywalk', database]);
  deploy(database, resolve(api, 'prisma/schema.prisma'));
  sql(database, snapshot);
}
assert.equal(fingerprint(name), originalFingerprint, 'Snapshot must match source');
const copied = JSON.parse(
  sql(
    name,
    `SELECT jsonb_build_object('stops',(SELECT count(*) FROM route_stops),'routes',(SELECT count(*) FROM routes));`,
  ).trim(),
);

// Exact duplicates must merge; similar places, different metadata and cities must not.
sql(
  name,
  `
INSERT INTO cities SELECT (jsonb_populate_record(NULL::cities, to_jsonb(c) ||
  '{"id":"preview_city","slug":"preview-city","name":"Preview city"}'::jsonb)).* FROM cities c ORDER BY id LIMIT 1;
INSERT INTO routes SELECT (jsonb_populate_record(NULL::routes, to_jsonb(r) ||
  '{"id":"preview_route","slug":"preview-route"}'::jsonb)).* FROM routes r ORDER BY id LIMIT 1;
INSERT INTO routes SELECT (jsonb_populate_record(NULL::routes, to_jsonb(r) ||
  '{"id":"preview_cross_route","slug":"preview-cross-route","cityId":"preview_city"}'::jsonb)).* FROM routes r ORDER BY id LIMIT 1;
CREATE TABLE preview_source AS SELECT * FROM route_stops ORDER BY id LIMIT 1;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM preview_source) THEN RAISE EXCEPTION 'Need seeded source stops'; END IF; END $$;
INSERT INTO route_stops SELECT (jsonb_populate_record(NULL::route_stops,to_jsonb(s)||
  '{"id":"preview_exact","routeId":"preview_route","position":1}'::jsonb)).* FROM preview_source s;
INSERT INTO route_stops SELECT (jsonb_populate_record(NULL::route_stops,to_jsonb(s)||
  '{"id":"preview_coordinates","routeId":"preview_route","position":2}'::jsonb || jsonb_build_object('latitude',latitude+0.0001))).* FROM preview_source s;
INSERT INTO route_stops SELECT (jsonb_populate_record(NULL::route_stops,to_jsonb(s)||
  '{"id":"preview_visit","routeId":"preview_route","position":3}'::jsonb || jsonb_build_object('visitMinutes',"visitMinutes"+1))).* FROM preview_source s;
INSERT INTO route_stops SELECT (jsonb_populate_record(NULL::route_stops,to_jsonb(s)||
  '{"id":"preview_description","routeId":"preview_route","position":4}'::jsonb || jsonb_build_object('description',description||' different'))).* FROM preview_source s;
INSERT INTO route_stops SELECT (jsonb_populate_record(NULL::route_stops,to_jsonb(s)||
  '{"id":"preview_cross_city","routeId":"preview_cross_route","position":1}'::jsonb)).* FROM preview_source s;
`,
);
const before = fingerprint(name);
deploy(name, resolve(preview, 'schema.prisma'));
assert.equal(
  fingerprint(name),
  before,
  'All legacy columns, IDs, order and metadata must be preserved',
);
// The additive routing column is excluded from legacy hashes, but must start empty.
assert.equal(
  sql(name, 'SELECT count(*) FROM routes WHERE "walkingSnapshot" IS NOT NULL;').trim(),
  '0',
);
const counts = JSON.parse(
  sql(
    name,
    `SELECT jsonb_build_object('stops',(SELECT count(*) FROM route_stops),
  'places',(SELECT count(*) FROM places),'unlinked',(SELECT count(*) FROM route_stops WHERE "placeId" IS NULL));`,
  ).trim(),
);
assert.equal(counts.unlinked, 0);
sql(
  name,
  `DO $$
DECLARE source_place text; candidate text;
BEGIN
 SELECT "placeId" INTO source_place FROM route_stops WHERE id=(SELECT id FROM preview_source);
 SELECT "placeId" INTO candidate FROM route_stops WHERE id='preview_exact';
 IF source_place IS DISTINCT FROM candidate THEN RAISE EXCEPTION 'Exact duplicate did not merge'; END IF;
 IF EXISTS (SELECT 1 FROM route_stops WHERE id IN ('preview_coordinates','preview_visit','preview_description','preview_cross_city') AND "placeId"=source_place) THEN
   RAISE EXCEPTION 'Distinct place content was merged';
 END IF;
 IF EXISTS (SELECT 1 FROM places WHERE "isAvailable") THEN RAISE EXCEPTION 'Imported places must await review'; END IF;
 BEGIN
   DELETE FROM places WHERE id=source_place;
   RAISE EXCEPTION 'Referenced Place deletion was allowed';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 IF EXISTS (SELECT 1 FROM route_stops s JOIN routes r ON r.id=s."routeId" JOIN places p ON p.id=s."placeId" WHERE p."cityId"<>r."cityId") THEN
   RAISE EXCEPTION 'Cross-city link';
 END IF;
END $$;`,
);
// Remove only the disposable helper created by this verifier, then compare the actual schema.
sql(name, 'DROP TABLE preview_source;');
run(
  process.execPath,
  [
    cli,
    'migrate',
    'diff',
    '--from-url',
    url(name),
    '--to-schema-datamodel',
    resolve(preview, 'schema.prisma'),
    '--exit-code',
  ],
  { env: { ...process.env, DATABASE_URL: url(name) } },
);
// Generate only the isolated preview client, never the active @prisma/client.
run(process.execPath, [cli, 'generate', '--schema', resolve(preview, 'schema.prisma')], {
  env: { ...process.env, DATABASE_URL: url(name) },
});
// Prisma records migration success; a second deploy must be a no-op.
const after = fingerprint(name);
deploy(name, resolve(preview, 'schema.prisma'));
assert.equal(fingerprint(name), after);
const migration = readFileSync(
  resolve(preview, 'migrations/20261126000100_expand_places/migration.sql'),
  'utf8',
);
const failSql = migration.replace(
  /COMMIT;\s*$/,
  "DO $$ BEGIN RAISE EXCEPTION 'intentional rollback test'; END $$;\nCOMMIT;\n",
);
const failed = spawnSync(
  'docker',
  [
    'compose',
    'exec',
    '-T',
    'postgres',
    'psql',
    '-X',
    '-U',
    'citywalk',
    '-d',
    rollbackName,
    '-v',
    'ON_ERROR_STOP=1',
  ],
  { cwd: root, input: failSql, encoding: 'utf8' },
);
assert.notEqual(failed.status, 0);
assert.match(failed.stderr, /intentional rollback test/);
assert.equal(sql(rollbackName, "SELECT to_regclass('public.places') IS NULL;").trim(), 't');
assert.equal(
  sql(
    rollbackName,
    "SELECT count(*) FROM information_schema.columns WHERE table_name='route_stops' AND column_name='placeId';",
  ).trim(),
  '0',
);
assert.equal(fingerprint(rollbackName), originalFingerprint);
assert.equal(
  fingerprint('citywalk'),
  originalFingerprint,
  'Development content must remain unchanged',
);
const report = {
  verifiedAt: new Date().toISOString(),
  previewDatabase: name,
  rollbackDatabase: rollbackName,
  sourceCopied: copied,
  testCounts: counts,
  checks: [
    'legacy data unchanged',
    'exact duplicates merge',
    'different coordinates remain separate',
    'different visit time remains separate',
    'different description remains separate',
    'cross-city places separate',
    'all stops linked',
    'imports unavailable pending review',
    'referenced Place deletion restricted',
    'second Prisma deploy is a no-op',
    'failed migration rolls back DDL and data',
    'source database unchanged',
    'migrated schema matches preview',
    'isolated preview client generated',
  ],
  activeSchemaChanged: false,
  activeDatabaseMigrated: false,
};
writeFileSync(
  resolve(root, '../docs/integration/places-verification.json'),
  JSON.stringify(report, null, 2) + '\n',
);
console.warn(JSON.stringify(report, null, 2));
