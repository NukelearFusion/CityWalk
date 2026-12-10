import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { connectPreviewDatabase } from './database.js';
import { createPlacesApp } from './app.js';
import { ApiError } from './contracts.js';
import type { WalkingProvider } from './walking.js';
import { MAX_CANDIDATES, type generateWalk } from './generator.js';
const { prisma: db } = connectPreviewDatabase();
let server: Server, base: string;
const cities: string[] = [],
  places: string[] = [];
let calls = 0,
  distance = 1000,
  walking = 10,
  failure = false;
let reverseOnly = false;
let during: (() => Promise<void>) | undefined;
const provider: WalkingProvider = async (ps) => {
  calls++;
  if (during) await during();
  if (failure) throw new ApiError(503, 'ROUTING_UNAVAILABLE', 'Upstream detail');
  const visits = ps.reduce((n, p) => n + p.visitDurationMinutes, 0);
  return {
    source: 'openrouteservice',
    legDurationsMinutes: Array.from({ length: ps.length - 1 }, () => walking / (ps.length - 1)),
    geometry: { type: 'LineString', coordinates: ps.map((p) => [p.longitude, p.latitude]) },
    statistics: {
      distanceMeters: reverseOnly && ps[0]!.latitude < ps[1]!.latitude ? 3001 : distance,
      walkingDurationMinutes: walking,
      visitDurationMinutes: visits,
      totalDurationMinutes: visits + walking,
      estimatedCostPln: ps.reduce((n, p) => n + p.estimatedCostPln, 0),
      stopCount: ps.length,
    },
  };
};
async function fixture(
  categories: ('sightseeing' | 'nature' | 'food' | 'entertainment')[][] = [
    ['sightseeing'],
    ['sightseeing'],
  ],
) {
  reverseOnly = false;
  calls = 0;
  distance = 1000;
  walking = 10;
  failure = false;
  during = undefined;
  const city = await db.city.create({
    data: {
      name: 'Generator test',
      slug: randomUUID(),
      country: 'Polska',
      centerLatitude: 52.4,
      centerLongitude: 16.9,
    },
  });
  cities.push(city.id);
  const ids: string[] = [];
  for (const [index, categoryIds] of categories.entries()) {
    const p = await db.place.create({
      data: {
        cityId: city.id,
        name: 'Test Place ' + index,
        description: 'Description',
        address: 'Address',
        categoryIds,
        latitude: 52.4 + index * 0.001,
        longitude: 16.9,
        visitDurationMinutes: 10,
        estimatedCostPln: 0,
        isAvailable: true,
      },
    });
    ids.push(p.id);
    places.push(p.id);
  }
  return { cityId: city.id, ids };
}
function input(cityId: string) {
  return {
    cityId,
    categoryIds: ['sightseeing'],
    budgetPln: 0,
    maxMinutes: 60,
    walkingIntensity: 'low',
  };
}
async function request(body: unknown, query = '') {
  const r = await fetch(base + '/api/v1/route-generator' + query, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    status: r.status,
    body: (await r.json()) as {
      data: Awaited<ReturnType<typeof generateWalk>>;
      error: { code: string; issues?: unknown[] };
    },
  };
}
before(async () => {
  await new Promise<void>((resolve) => {
    server = createPlacesApp(db, randomBytes(32), true, provider).listen(0, '127.0.0.1', () =>
      resolve(),
    );
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await db.place.deleteMany({ where: { id: { in: places } } });
  await db.city.deleteMany({ where: { id: { in: cities } } });
  await db.$disconnect();
});
test('anonymous generation returns ordered public Places, provider path/statistics and persists nothing', async () => {
  const f = await fixture();
  const before = await db.route.count();
  const r = await request(input(f.cityId));
  assert.equal(r.status, 200);
  assert.equal('id' in r.body.data, false);
  assert.equal(r.body.data.stops.length, 2);
  assert.equal(r.body.data.statistics.totalDurationMinutes, 30);
  assert.deepEqual(
    r.body.data.stops.map((s) => s.position),
    [1, 2],
  );
  assert.equal('isAvailable' in r.body.data.stops[0]!.place, false);
  assert.equal('providerIdentity' in r.body.data.stops[0]!.place, false);
  assert.equal(await db.route.count(), before);
  assert.equal(calls, 1);
});
test('validation rejects coercion, duplicates, unknown fields and queries before provider calls', async () => {
  const f = await fixture(),
    good = input(f.cityId);
  for (const body of [
    { ...good, maxMinutes: '60' },
    { ...good, budgetPln: -1 },
    { ...good, maxMinutes: 29 },
    { ...good, categoryIds: [] },
    { ...good, categoryIds: ['food', 'food'] },
    { ...good, walkingIntensity: 'fast' },
    { ...good, excludePlaceIds: ['x', 'x'] },
    { ...good, unknown: true },
    { ...good, maxMinutes: 721 },
  ])
    assert.equal((await request(body)).status, 400);
  assert.equal((await request(good, '?page=1')).status, 400);
  assert.equal(calls, 0);
});
test('unsupported city is distinct from infeasibility', async () => {
  const r = await request(input('unknown_city'));
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'CITY_NOT_SUPPORTED');
});
test('OR matching accepts a requested subset and excludes unavailable and unrelated Places', async () => {
  const f = await fixture([['sightseeing'], ['sightseeing'], ['food'], ['nature']]);
  await db.place.update({ where: { id: f.ids[2] }, data: { isAvailable: false } });
  const r = await request({ ...input(f.cityId), categoryIds: ['sightseeing', 'food'] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.categoryIds, ['sightseeing']);
  assert.equal(r.body.data.stops.length, 2);
});
test('hard exclusions are enforced; unknown and other-city IDs are harmless', async () => {
  const other = await fixture();
  const f = await fixture([['sightseeing'], ['sightseeing'], ['sightseeing']]);
  const r = await request({
    ...input(f.cityId),
    excludePlaceIds: [f.ids[0], other.ids[0], 'unknown_place'],
  });
  assert.equal(r.status, 200);
  assert.ok(r.body.data.stops.every((s) => s.place.id !== f.ids[0]));
  const none = await request({ ...input(f.cityId), excludePlaceIds: f.ids });
  assert.equal(none.body.error.code, 'NO_FEASIBLE_ROUTE');
});
test('fixed budget/visit infeasibility needs no provider call', async () => {
  const f = await fixture();
  await db.place.updateMany({
    where: { id: { in: f.ids } },
    data: { estimatedCostPln: 10, visitDurationMinutes: 25 },
  });
  const r = await request({ ...input(f.cityId), budgetPln: 15, maxMinutes: 30 });
  assert.equal(r.status, 422);
  assert.equal(calls, 0);
});
test('inclusive rounded intensity and total-time limits use provider values', async () => {
  const f = await fixture();
  distance = 3000;
  assert.equal((await request({ ...input(f.cityId), maxMinutes: 30 })).status, 200);
  distance = 3001;
  assert.equal((await request(input(f.cityId))).body.error.code, 'NO_FEASIBLE_ROUTE');
  distance = 1000;
  walking = 11;
  assert.equal((await request({ ...input(f.cityId), maxMinutes: 30 })).status, 422);
  distance = 10000;
  assert.equal((await request({ ...input(f.cityId), walkingIntensity: 'high' })).status, 200);
});
test('greedy extensions remain feasible and prefer broader requested coverage', async () => {
  const f = await fixture([['sightseeing'], ['nature'], ['sightseeing']]);
  const r = await request({ ...input(f.cityId), categoryIds: ['sightseeing', 'nature'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.stops.length, 3);
  assert.deepEqual(r.body.data.categoryIds, ['sightseeing', 'nature']);
  assert.equal(r.body.data.statistics.visitDurationMinutes, 30);
});
test('provider failures are service errors, not an infeasibility result', async () => {
  const f = await fixture();
  failure = true;
  const r = await request(input(f.cityId));
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, 'SERVICE_UNAVAILABLE');
});
test('concurrent Place changes reject the stale result without persistence', async () => {
  const f = await fixture();
  during = async () => {
    await db.place.update({ where: { id: f.ids[0] }, data: { isAvailable: false } });
  };
  const r = await request(input(f.cityId));
  during = undefined;
  assert.equal(r.status, 503);
});
test('bounded search does not claim infeasibility for untested pairs', async () => {
  const f = await fixture(Array.from({ length: 5 }, () => ['sightseeing']));
  distance = 3001;
  const r = await request(input(f.cityId));
  assert.equal(r.status, 503);
  assert.equal(calls, 6);
});
test('candidate capacity never silently truncates the pool', async () => {
  const f = await fixture(Array.from({ length: MAX_CANDIDATES + 1 }, () => ['sightseeing']));
  assert.equal((await request(input(f.cityId))).status, 503);
  assert.equal(calls, 0);
});

test('opposite walking directions are tested before declaring infeasibility', async () => {
  const f = await fixture();
  reverseOnly = true;
  const r = await request(input(f.cityId));
  assert.equal(r.status, 200);
  assert.equal(r.body.data.stops[0]!.place.id, f.ids[1]);
  assert.equal(calls, 2);
});

test('regeneration returns a disjoint feasible route when the catalogue has alternatives', async () => {
  const f = await fixture(Array.from({ length: 6 }, () => ['sightseeing']));
  const first = await request({ ...input(f.cityId), maxMinutes: 30 });
  assert.equal(first.status, 200);
  const excluded = first.body.data.stops.map((s) => s.place.id);
  const second = await request({ ...input(f.cityId), maxMinutes: 30, excludePlaceIds: excluded });
  assert.equal(second.status, 200);
  assert.ok(second.body.data.stops.length >= 2);
  assert.ok(second.body.data.stops.every((s) => !excluded.includes(s.place.id)));
  assert.ok(second.body.data.statistics.totalDurationMinutes <= 30);
  assert.equal(second.body.data.statistics.estimatedCostPln, 0);
});

test('expanded preview catalogue accepts 31 candidates within the provider call budget', async () => {
  const f = await fixture(Array.from({ length: 31 }, () => ['sightseeing']));
  const r = await request(input(f.cityId));
  assert.equal(r.status, 200);
  assert.ok(calls <= 6);
});

async function coffee(id: string) {
  await db.osmPlaceSource.create({
    data: { placeId: id, providerPlaceId: 'test/' + id, details: { planningFoodRole: 'coffee' } },
  });
}
test('two unknown food stops count as meals and fail before provider calls', async () => {
  const f = await fixture([['food'], ['food']]);
  const r = await request({ ...input(f.cityId), categoryIds: ['food'] });
  assert.equal(r.status, 422);
  assert.equal(calls, 0);
});
test('two coffee stops cannot form a pair', async () => {
  const f = await fixture([['food'], ['food']]);
  for (const id of f.ids) await coffee(id);
  assert.equal((await request({ ...input(f.cityId), categoryIds: ['food'] })).status, 422);
  assert.equal(calls, 0);
});
test('greedy extensions retain at most one meal and one coffee including mixed categories', async () => {
  const f = await fixture([['food'], ['food'], ['food', 'sightseeing'], ['food'], ['sightseeing']]);
  await coffee(f.ids[2]!);
  await coffee(f.ids[3]!);
  const r = await request({
    ...input(f.cityId),
    categoryIds: ['food', 'sightseeing'],
    maxMinutes: 120,
  });
  assert.equal(r.status, 200);
  const selected = r.body.data.stops.map((s) => s.place.id);
  assert.equal(selected.filter((id) => f.ids.slice(0, 2).includes(id)).length, 1);
  assert.equal(selected.filter((id) => f.ids.slice(2, 4).includes(id)).length, 1);
  assert.ok(selected.includes(f.ids[4]!));
});
test('role changes during calculation reject the stale result', async () => {
  const f = await fixture([['food'], ['food']]);
  await coffee(f.ids[1]!);
  during = async () => {
    await db.osmPlaceSource.update({
      where: { placeId: f.ids[1]! },
      data: { details: { planningFoodRole: 'meal' } },
    });
  };
  assert.equal((await request({ ...input(f.cityId), categoryIds: ['food'] })).status, 503);
  during = undefined;
});

async function schedule(id: string, weekly: number[][][]) {
  await db.osmPlaceSource.create({
    data: {
      placeId: id,
      providerPlaceId: 'hours-test/' + id,
      details: {
        openingSchedule: {
          timezone: 'Europe/Warsaw',
          weekly,
          exceptions: {},
          source: 'https://example.com',
          checkedOn: '2026-12-10',
        },
      },
    },
  });
}
test('timed generation rejects closed pairs and returns explicit unknown for missing hours', async () => {
  const f = await fixture();
  await schedule(
    f.ids[0]!,
    Array.from({ length: 7 }, () => [[720, 1320]]),
  );
  assert.equal(
    (await request({ ...input(f.cityId), startAt: '2026-12-10T08:00:00+01:00' })).status,
    422,
  );
  const good = await request({ ...input(f.cityId), startAt: '2026-12-10T12:00:00+01:00' });
  assert.equal(good.status, 200);
  assert.deepEqual(
    good.body.data.schedule!.stops!.map((s) => s.openingStatus),
    ['scheduled_open', 'unknown'],
  );
  assert.equal((await request({ ...input(f.cityId), startAt: '2026-12-10T12:00:00' })).status, 400);
});
test('arrival time after previous visits matters and greedy additions cannot run past closing', async () => {
  const f = await fixture([['sightseeing'], ['nature'], ['sightseeing']]);
  for (const id of f.ids)
    await schedule(
      id,
      Array.from({ length: 7 }, () => [[720, 750]]),
    );
  const r = await request({
    ...input(f.cityId),
    categoryIds: ['sightseeing', 'nature'],
    maxMinutes: 120,
    startAt: '2026-12-10T12:00:00+01:00',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.stops.length, 2);
});
