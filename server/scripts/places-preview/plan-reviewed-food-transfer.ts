import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  PrismaClient,
  type Prisma,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase, serverRoot } from './database.js';
import {
  readReviewed,
  planTransfer,
  applyRehearsal,
  inventory,
  digest,
  sameName,
  metres,
  replacementIdentities,
} from './reviewed-food-transfer.js';
import { demoPlaces } from './demo-places-data.js';
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--rehearse'))
  throw Error(
    'Use no args (read-only plan) or --rehearse (isolated copy only). No main apply option exists.',
  );
const source = connectPreviewDatabase();
const targetUrl = new URL(source.url);
targetUrl.pathname = '/citywalk';
const main = new PrismaClient({ datasources: { db: { url: targetUrl.toString() } } });
const reportPath = resolve(
  serverRoot,
  args[0] === '--rehearse'
    ? '../docs/integration/reviewed-food-transfer-rehearsal-verification.json'
    : '../docs/integration/reviewed-food-transfer-plan-verification.json',
);
async function snapshot(db: PrismaClient) {
  const result: Record<string, Prisma.JsonValue[]> = {};
  for (const table of ['cities', 'routes', 'route_stops', 'route_images']) {
    // Table names are fixed above, never CLI/user input. Read only public catalogue data.
    const rows = await db.$queryRawUnsafe<{ row: Prisma.JsonValue }[]>(
      `SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY t.id`,
    );
    result[table] = rows.map((r) => r.row);
  }
  return result;
}
function deploy(url: string, schema: string) {
  execFileSync(
    process.execPath,
    [
      resolve(serverRoot, 'node_modules/prisma/build/index.js'),
      'migrate',
      'deploy',
      '--schema',
      schema,
    ],
    { cwd: serverRoot, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe', timeout: 120000 },
  );
}
let rehearsal: PrismaClient | undefined;
let rehearsalName: string | undefined;
try {
  const bundles = await source.prisma.$transaction((tx) => readReviewed(tx), {
    isolationLevel: 'RepeatableRead',
  });
  const publicBefore = await main.$transaction((tx) => snapshot(tx as PrismaClient), {
    isolationLevel: 'RepeatableRead',
  });
  const beforeHash = digest(publicBefore);
  const mainPlan = await main.$transaction((tx) => planTransfer(tx, bundles), {
    isolationLevel: 'RepeatableRead',
  });
  const mainInventory = await inventory(main);
  const futureDemoDuplicates = demoPlaces.flatMap((d) =>
    bundles
      .filter((b) => sameName(d.name, b.place.name) && metres(d, b.place) < 200)
      .map((b) => ({
        demoId: 'demo_poi_' + d.key,
        name: b.place.name,
        osmIdentity: b.place.providerPlaceId,
        explicitMapping: replacementIdentities['demo_poi_' + d.key] === b.place.providerPlaceId,
      })),
  );
  const result: Record<string, unknown> = {
    sourceDatabase: source.database,
    targetDatabase: 'citywalk',
    mode: args.length ? 'isolated-rehearsal' : 'read-only-plan',
    sourceCount: bundles.length,
    sourceSnapshot: bundles,
    sourceHistoryCount: bundles.reduce((n, b) => n + b.history.length, 0),
    mainCatalogue: {
      legacyStops: mainInventory.legacy.length,
      places: mainInventory.places.length,
      missingTables: mainInventory.missing,
    },
    mainPlan,
    futureDemoDuplicates,
    mainPublicFingerprintBefore: beforeHash,
  };
  if (args[0] === '--rehearse') {
    rehearsalName = 'citywalk_transfer_rehearsal_' + Date.now();
    if (!/^citywalk_transfer_rehearsal_\d+$/.test(rehearsalName))
      throw Error('Invalid rehearsal database');
    await main.$executeRawUnsafe(`CREATE DATABASE "${rehearsalName}"`);
    const url = new URL(targetUrl);
    url.pathname = '/' + rehearsalName;
    rehearsal = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    deploy(url.toString(), 'apps/api/prisma/schema.prisma');
    for (const [table, rows] of Object.entries(publicBefore)) {
      if (!['cities', 'routes', 'route_stops', 'route_images'].includes(table))
        throw Error('Unexpected public table');
      for (const row of rows)
        await rehearsal.$executeRawUnsafe(
          `INSERT INTO "${table}" SELECT (jsonb_populate_record(NULL::"${table}", $1::jsonb)).*`,
          JSON.stringify(row),
        );
    }
    if (digest(await snapshot(rehearsal)) !== beforeHash)
      throw Error('Rehearsal public copy differs from main');
    deploy(url.toString(), 'apps/api/prisma/places-preview/schema.prisma');
    // Rehearse the same DEMO_PLACES=on catalogue used by the main entry point.
    const city = await rehearsal.city.findUniqueOrThrow({ where: { slug: 'poznan' } });
    for (const { key, ...data } of demoPlaces)
      await rehearsal.place.create({
        data: { ...data, id: 'demo_poi_' + key, cityId: city.id, isAvailable: true },
      });
    const firstPlan = await planTransfer(rehearsal, bundles);
    result.rehearsalDatabase = rehearsalName;
    result.rehearsalPlan = firstPlan;
    if (firstPlan.blockers.length)
      throw Error('Rehearsal blocked: ' + firstPlan.blockers.join('; '));
    result.firstRun = await applyRehearsal(rehearsal, bundles, firstPlan.fingerprint);
    const again = await planTransfer(rehearsal, bundles);
    result.secondRun = await applyRehearsal(rehearsal, bundles, again.fingerprint);
    const reread = await readReviewed(rehearsal);
    if (digest(reread) !== digest(bundles))
      throw Error('Transferred fields, provenance or history differ');
    const afterPublic = await snapshot(rehearsal);
    // Additive Places migration adds only canonical-link/snapshot columns to legacy public rows.
    const stripped = JSON.parse(JSON.stringify(afterPublic));
    for (let i = 0; i < stripped.routes.length; i++)
      if (!('walkingSnapshot' in (publicBefore.routes![i] as object)))
        delete stripped.routes[i].walkingSnapshot;
    for (let i = 0; i < stripped.route_stops.length; i++)
      if (!('placeId' in (publicBefore.route_stops![i] as object)))
        delete stripped.route_stops[i].placeId;
    if (digest(stripped) !== beforeHash)
      throw Error('Legacy route content changed during rehearsal');
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/places-preview/demo-places.ts'], {
      cwd: serverRoot,
      env: { ...process.env, DATABASE_URL: url.toString(), DEMO_PLACES: 'on' },
      stdio: 'pipe',
      timeout: 30000,
    });
    const finalPlan = await planTransfer(rehearsal, bundles);
    if (finalPlan.retireDemoIds.length || finalPlan.blockers.length)
      throw Error('Demo restart recreated duplicate venues');
    result.rehearsalValidated = {
      allTenFieldsAndSourcesAndHistoryMatch: true,
      legacyCataloguePreserved: true,
      demoRestartDoesNotReenableDuplicates: true,
      availablePlaces: await rehearsal.place.count({ where: { isAvailable: true } }),
    };
  }
  result.mainPublicFingerprintAfter = digest(await snapshot(main));
  if (result.mainPublicFingerprintAfter !== beforeHash)
    throw Error('Main public catalogue changed during comparison');
  writeFileSync(reportPath, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.warn(
    JSON.stringify(
      {
        reportPath,
        sourceCount: bundles.length,
        sourceHistoryCount: result.sourceHistoryCount,
        mainBlockers: mainPlan.blockers,
        futureDemoDuplicates,
        firstRun: result.firstRun,
        secondRun: result.secondRun,
        rehearsalValidated: result.rehearsalValidated,
        mainUnchanged: true,
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Comparison failed');
  process.exitCode = 1;
} finally {
  await source.prisma.$disconnect();
  if (rehearsal) await rehearsal.$disconnect();
  if (rehearsalName && /^citywalk_transfer_rehearsal_\d+$/.test(rehearsalName)) {
    try {
      await main.$executeRawUnsafe(`DROP DATABASE "${rehearsalName}" WITH (FORCE)`);
    } catch {
      console.error('Rehearsal cleanup failed: ' + rehearsalName);
      process.exitCode = 1;
    }
  }
  await main.$disconnect();
}
