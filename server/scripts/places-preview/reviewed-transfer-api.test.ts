import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  PrismaClient,
  type PlacePlanningChange,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase, serverRoot } from './database.js';
import {
  planTransfer,
  applyRehearsal,
  type Bundle,
  assertLocalMainUrl,
  digest,
} from './reviewed-food-transfer.js';
test('isolated transfer preserves snapshots, rejects duplicates/stale plans and replays without writes', async () => {
  const source = connectPreviewDatabase();
  assert.throws(
    () => assertLocalMainUrl('postgresql://user:password@remote.example:5433/citywalk'),
    /Only local/,
  );
  assert.throws(
    () => assertLocalMainUrl('postgresql://user:password@localhost:5433/other'),
    /Only local/,
  );
  const name = 'citywalk_transfer_rehearsal_' + Date.now();
  assert.match(name, /^citywalk_transfer_rehearsal_\d+$/);
  let target: PrismaClient | undefined;
  let created = false;
  try {
    await assert.rejects(applyRehearsal(source.prisma, [], 'invalid'), /explicitly allowed target/);
    await source.prisma.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(source.url);
    url.pathname = '/' + name;
    execFileSync(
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
        env: { ...process.env, DATABASE_URL: url.toString() },
        stdio: 'pipe',
        timeout: 120000,
      },
    );
    target = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    const city = await target.city.create({
      data: {
        name: 'Poznań',
        slug: 'poznan',
        country: 'Polska',
        centerLatitude: 52.4,
        centerLongitude: 16.9,
      },
    });
    const place = await target.place.create({
      data: {
        cityId: city.id,
        name: 'Brovaria',
        description: 'Synthetic transfer fixture, not real reviewed data',
        address: 'Synthetic address',
        latitude: 52.4091,
        longitude: 16.933,
        categoryIds: ['food'],
        isAvailable: true,
        provider: 'openstreetmap',
        providerPlaceId: 'node/6525542573',
        estimatedCostPln: 55,
        visitDurationMinutes: 35,
      },
    });
    const provenance = await target.osmPlaceSource.create({
      data: {
        placeId: place.id,
        providerPlaceId: place.providerPlaceId!,
        details: {
          review: { synthetic: true },
          planningFoodRole: 'coffee',
          openingSchedule: { timezone: 'Europe/Warsaw', synthetic: true },
        },
      },
    });
    const history: PlacePlanningChange = {
      id: randomUUID(),
      placeId: place.id,
      revision: 'a'.repeat(64),
      actorId: 'former-admin-not-copied',
      note: 'Synthetic historical review',
      before: { placeId: place.id, estimatedCostPln: 20 },
      after: { placeId: place.id, estimatedCostPln: 55 },
      createdAt: new Date('2026-12-10T12:00:00Z'),
    };
    const bundles: Bundle[] = [{ place, source: provenance, history: [history] }];
    await target.place.delete({ where: { id: place.id } });
    await target.place.create({
      data: {
        ...place,
        id: 'demo_poi_brovaria',
        provider: null,
        providerPlaceId: null,
        estimatedCostPln: 1,
      },
    });
    const linkedRoute = await target.route.create({
      data: {
        cityId: city.id,
        slug: 'linked-demo',
        name: 'Synthetic published fixture',
        category: 'HISTORICAL',
        status: 'PUBLISHED',
      },
    });
    await target.routeStop.create({
      data: {
        routeId: linkedRoute.id,
        position: 1,
        name: 'Synthetic stop',
        latitude: place.latitude,
        longitude: place.longitude,
        placeId: 'demo_poi_brovaria',
      },
    });
    const linkedPlan = await planTransfer(target, bundles);
    assert.ok(linkedPlan.blockers.some((b) => b.includes('belongs to a route')));
    await assert.rejects(applyRehearsal(target, bundles, linkedPlan.fingerprint), /Blocked/);
    assert.equal(
      (await target.place.findUniqueOrThrow({ where: { id: 'demo_poi_brovaria' } })).isAvailable,
      true,
    );
    await target.route.delete({ where: { id: linkedRoute.id } });
    const plan = await planTransfer(target, bundles);
    assert.deepEqual(plan.blockers, []);
    assert.deepEqual(plan.retireDemoIds, ['demo_poi_brovaria']);
    await assert.rejects(applyRehearsal(target, bundles, 'outdated-plan'), /stale/);
    assert.equal(await target.osmPlaceSource.count(), 0);
    const applied = await applyRehearsal(target, bundles, plan.fingerprint);
    assert.deepEqual(applied, { created: 1, histories: 1, retiredDemos: 1 });
    assert.equal(digest(await target.place.findUnique({ where: { id: place.id } })), digest(place));
    assert.equal(
      digest(await target.osmPlaceSource.findUnique({ where: { placeId: place.id } })),
      digest(provenance),
    );
    assert.equal(
      digest(await target.placePlanningChange.findUnique({ where: { id: history.id } })),
      digest(history),
    );
    assert.equal(
      (await target.place.findUniqueOrThrow({ where: { id: 'demo_poi_brovaria' } })).isAvailable,
      false,
    );
    const second = await planTransfer(target, bundles);
    assert.deepEqual(await applyRehearsal(target, bundles, second.fingerprint), {
      created: 0,
      histories: 0,
      retiredDemos: 0,
    });
    const dupe = await target.place.create({
      data: { ...place, id: 'unknown_similar_place', provider: null, providerPlaceId: null },
    });
    const blocked = await planTransfer(target, bundles);
    assert.ok(blocked.blockers.some((b) => b.includes('Possible duplicate')));
    await assert.rejects(applyRehearsal(target, bundles, blocked.fingerprint), /Blocked/);
    assert.equal(await target.placePlanningChange.count(), 1);
    await target.place.delete({ where: { id: dupe.id } });
    await target.place.update({ where: { id: place.id }, data: { estimatedCostPln: 999 } });
    const curated = await planTransfer(target, bundles);
    assert.ok(curated.blockers.some((b) => b.includes('no automatic overwrite')));
    await assert.rejects(applyRehearsal(target, bundles, curated.fingerprint), /Blocked/);
    assert.equal(
      (await target.place.findUniqueOrThrow({ where: { id: place.id } })).estimatedCostPln,
      999,
    );
    const conflicting = structuredClone(bundles);
    conflicting[0]!.history[0]!.note = 'Different history';
    assert.ok(
      (await planTransfer(target, conflicting)).blockers.some((b) =>
        b.includes('History collision'),
      ),
    );
  } finally {
    if (target) await target.$disconnect();
    if (created) await source.prisma.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
    await source.prisma.$disconnect();
  }
});
