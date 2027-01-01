import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { connectPreviewDatabase } from './database.js';
import { createPlacesApp, issuePreviewToken } from './app.js';
import { summarizeGeneration } from './generator-diagnostic-summary.js';
import { ApiError } from './contracts.js';
import type { WalkingProvider } from './walking.js';
import { MAX_CANDIDATES, type generateWalk, type GenerationTrace } from './generator.js';
const { prisma: db } = connectPreviewDatabase();
let server: Server, base: string;
const secret = randomBytes(32);
let adminToken: string, userToken: string;
const users: string[] = [];
const cities: string[] = [],
  places: string[] = [];
let calls = 0,
  distance = 1000,
  walking = 10,
  failure = false;
let reverseOnly = false;
let missingLegs = false;
let during: (() => Promise<void>) | undefined;
const provider: WalkingProvider = async (ps) => {
  calls++;
  if (during) await during();
  if (failure) throw new ApiError(503, 'ROUTING_UNAVAILABLE', 'Upstream detail');
  const visits = ps.reduce((n, p) => n + p.visitDurationMinutes, 0);
  return {
    source: 'openrouteservice',
    legDurationsMinutes: missingLegs
      ? undefined
      : Array.from({ length: ps.length - 1 }, () => walking / (ps.length - 1)),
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
  missingLegs = false;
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
  for (const role of ['ADMIN', 'USER'] as const) {
    const user = await db.user.create({
      data: {
        email: randomUUID() + '@example.test',
        passwordHash: 'not-a-real-password',
        displayName: 'Diagnostics test',
        role,
      },
    });
    users.push(user.id);
    const token = await issuePreviewToken(user.id, secret);
    if (role === 'ADMIN') adminToken = token;
    else userToken = token;
  }
  await new Promise<void>((resolve) => {
    server = createPlacesApp(db, secret, true, provider).listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await db.place.deleteMany({ where: { id: { in: places } } });
  await db.city.deleteMany({ where: { id: { in: cities } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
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

async function diagnose(body: unknown, token = adminToken, query = '') {
  const r = await fetch(base + '/api/v1/admin/route-generator/diagnostics' + query, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: r.status,
    cache: r.headers.get('cache-control'),
    body: (await r.json()) as {
      data: GenerationTrace & {
        outcome: string;
        selectedPlaceIds: string[];
        summary: ReturnType<typeof summarizeGeneration>;
      };
    },
  };
}
test('diagnostics requires administrator and validates input before routing', async () => {
  const f = await fixture();
  for (const [token, status] of [
    ['', 401],
    [userToken, 403],
    ['invalid', 401],
  ] as const) {
    const r = await diagnose(input(f.cityId), token);
    assert.equal(r.status, status);
    assert.equal(r.cache, 'no-store');
  }
  assert.equal((await diagnose({ ...input(f.cityId), debug: true })).status, 400);
  assert.equal((await diagnose(input(f.cityId), adminToken, '?debug=1')).status, 400);
  assert.equal(calls, 0);
});
test('diagnostics success has selected IDs and no public response change or writes', async () => {
  const f = await fixture();
  const before = await db.route.count();
  const publicResult = await request(input(f.cityId));
  const r = await diagnose(input(f.cityId));
  assert.equal(r.status, 200);
  assert.equal(r.cache, 'no-store');
  assert.equal(r.body.data.outcome, 'success');
  assert.deepEqual(
    r.body.data.summary,
    summarizeGeneration(r.body.data, r.body.data.selectedPlaceIds),
  );
  assert.equal('summary' in publicResult.body.data, false);
  assert.deepEqual(
    r.body.data.selectedPlaceIds,
    publicResult.body.data.stops.map((s) => s.place.id),
  );
  assert.equal('attempts' in publicResult.body.data, false);
  assert.equal('providerIdentity' in r.body.data, false);
  assert.equal(await db.route.count(), before);
});
test('diagnostics reports each initial place filter without leaking metadata', async () => {
  const f = await fixture([
    ['sightseeing'],
    ['nature'],
    ['sightseeing'],
    ['sightseeing'],
    ['sightseeing'],
    ['sightseeing'],
  ]);
  await db.place.update({ where: { id: f.ids[0] }, data: { isAvailable: false } });
  await db.place.update({ where: { id: f.ids[2] }, data: { estimatedCostPln: 100 } });
  await db.place.update({ where: { id: f.ids[3] }, data: { visitDurationMinutes: 100 } });
  await db.place.update({ where: { id: f.ids[4] }, data: { address: '' } });
  const r = await diagnose({ ...input(f.cityId), excludePlaceIds: [f.ids[5]] });
  const codes = r.body.data.places.flatMap((p: { reasons: string[] }) => p.reasons);
  for (const c of [
    'UNAVAILABLE',
    'CATEGORY_MISMATCH',
    'INDIVIDUAL_BUDGET',
    'INDIVIDUAL_VISIT_TIME',
    'INCOMPLETE_CONTENT',
    'EXPLICITLY_EXCLUDED',
  ])
    assert.ok(codes.includes(c));
  assert.equal(r.body.data.failureReason, 'INSUFFICIENT_COMPLETE_CANDIDATES');
  assert.deepEqual(r.body.data.summary, summarizeGeneration(r.body.data));
  assert.equal(calls, 0);
});
test('diagnostics separates combined budget, time and food-role failures', async () => {
  for (const mode of ['budget', 'time', 'food']) {
    const f = await fixture(mode === 'food' ? [['food'], ['food']] : undefined);
    await db.place.updateMany({
      where: { id: { in: f.ids } },
      data:
        mode === 'budget'
          ? { estimatedCostPln: 40 }
          : mode === 'time'
            ? { visitDurationMinutes: 40 }
            : {},
    });
    const r = await diagnose({
      ...input(f.cityId),
      budgetPln: 60,
      categoryIds: mode === 'food' ? ['food'] : ['sightseeing'],
    });
    assert.equal(r.body.data.failureReason, 'NO_COMPATIBLE_PAIR');
    assert.ok(
      r.body.data.attempts[0]!.reasons.includes(
        mode === 'budget'
          ? 'COMBINED_BUDGET'
          : mode === 'time'
            ? 'COMBINED_VISIT_TIME'
            : 'FOOD_ROLE_LIMIT',
      ),
    );
    assert.equal(calls, 0);
  }
});
test('diagnostics reports routed distance and elapsed-time failures', async () => {
  for (const mode of ['distance', 'time']) {
    const f = await fixture();
    if (mode === 'distance') distance = 3001;
    else walking = 50;
    const r = await diagnose(input(f.cityId));
    assert.equal(r.body.data.failureReason, 'NO_FEASIBLE_TESTED_ROUTE');
    assert.ok(
      r.body.data.attempts.every((a: { reasons: string[] }) =>
        a.reasons.includes(mode === 'distance' ? 'WALKING_DISTANCE' : 'ROUTED_TOTAL_TIME'),
      ),
    );
    assert.equal(r.body.data.providerCalls, 2);
  }
});
test('diagnostics identifies closed visits and keeps unknown hours explicit', async () => {
  const f = await fixture([['food'], ['sightseeing']]);
  const body = {
    ...input(f.cityId),
    categoryIds: ['food', 'sightseeing'],
    startAt: '2026-12-29T13:00:00+01:00',
  };
  const unknown = await diagnose(body);
  assert.equal(unknown.body.data.outcome, 'success');
  assert.ok(
    unknown.body.data.attempts[0]!.openingChecks!.some(
      (c: { status: string }) => c.status === 'unknown',
    ),
  );
  await db.osmPlaceSource.create({
    data: {
      placeId: f.ids[0]!,
      providerPlaceId: 'diagnostic/' + randomUUID(),
      details: {
        openingSchedule: {
          timezone: 'Europe/Warsaw',
          weekly: Array.from({ length: 7 }, () => []),
          exceptions: {},
          source: 'https://example.test/hours',
          checkedOn: '2026-12-10',
        },
      },
    },
  });
  const closed = await diagnose(body);
  assert.equal(closed.body.data.outcome, 'failed');
  assert.ok(
    closed.body.data.attempts.every((a: { reasons: string[] }) =>
      a.reasons.includes('CLOSED_DURING_VISIT'),
    ),
  );
});
test('diagnostics separates provider failure, bounded search and concurrent changes', async () => {
  const f = await fixture();
  failure = true;
  const failed = await diagnose(input(f.cityId));
  assert.equal(failed.body.data.failureReason, 'WALKING_PROVIDER_UNAVAILABLE');
  assert.equal(JSON.stringify(failed.body).includes('Upstream detail'), false);
  assert.equal(failed.body.data.providerCalls, 1);
  const more = await fixture([['sightseeing'], ['sightseeing'], ['sightseeing'], ['sightseeing']]);
  distance = 3001;
  const limited = await diagnose(input(more.cityId));
  assert.equal(limited.body.data.failureReason, 'ROUTING_SEARCH_LIMIT');
  assert.equal(limited.body.data.providerCalls, 6);
  const changed = await fixture();
  during = async () => {
    await db.place.update({
      where: { id: changed.ids[0] },
      data: { description: 'Changed during generation' },
    });
  };
  const stale = await diagnose(input(changed.cityId));
  assert.equal(stale.body.data.failureReason, 'PLACES_CHANGED');
});
test('diagnostics identifies unsupported cities and candidate overflow', async () => {
  assert.equal((await diagnose(input('not-a-city'))).body.data.failureReason, 'CITY_NOT_SUPPORTED');
  const f = await fixture(Array.from({ length: MAX_CANDIDATES + 1 }, () => ['sightseeing']));
  const r = await diagnose(input(f.cityId));
  assert.equal(r.body.data.failureReason, 'CANDIDATE_CAPACITY');
  assert.equal(calls, 0);
});

test('diagnostics distinguishes missing walking leg times and bounds the inventory', async () => {
  const f = await fixture();
  missingLegs = true;
  const r = await diagnose({ ...input(f.cityId), startAt: '2026-12-29T13:00:00+01:00' });
  assert.equal(r.body.data.failureReason, 'WALKING_LEG_TIMES_UNAVAILABLE');
  const large = await fixture();
  const extra = Array.from({ length: 999 }, (_, i) => ({
    id: randomUUID(),
    cityId: large.cityId,
    name: 'Extra ' + i,
    description: 'Description',
    address: 'Address',
    latitude: 52.4,
    longitude: 16.9,
    categoryIds: ['sightseeing' as const],
    estimatedCostPln: 0,
    visitDurationMinutes: 10,
    isAvailable: false,
  }));
  await db.place.createMany({ data: extra });
  places.push(...extra.map((p) => p.id));
  const cap = await diagnose(input(large.cityId));
  assert.equal(cap.body.data.failureReason, 'DIAGNOSTIC_CAPACITY');
  assert.equal(cap.body.data.places.length, 0);
  assert.equal(calls, 0);
});
