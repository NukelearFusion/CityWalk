import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { connectPreviewDatabase } from './database.js';
import { createPlacesApp, issuePreviewToken } from './app.js';
import { MAX_QUALITY_PLACES } from './catalog-quality-router.js';
import type { inspectCatalog } from './catalog-quality.js';
const { prisma: db } = connectPreviewDatabase();
const secret = randomBytes(32);
const cities: string[] = [],
  places: string[] = [],
  users: string[] = [];
let server: Server, base: string, adminToken: string, userToken: string;
async function start(testMode: boolean) {
  const s = createPlacesApp(db, secret, testMode).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => s.once('listening', resolve));
  const address = s.address();
  assert.ok(address && typeof address !== 'string');
  return { server: s, base: `http://127.0.0.1:${address.port}` };
}
async function city() {
  const c = await db.city.create({
    data: {
      name: 'Quality HTTP test',
      slug: randomUUID(),
      country: 'Polska',
      centerLatitude: 52.4,
      centerLongitude: 16.9,
    },
  });
  cities.push(c.id);
  return c;
}
async function place(
  cityId: string,
  name: string,
  patch: {
    categoryIds?: ('food' | 'nature')[];
    estimatedCostPln?: number;
    visitDurationMinutes?: number;
    isAvailable?: boolean;
  } = {},
) {
  const p = await db.place.create({
    data: {
      cityId,
      name,
      description: 'Description',
      address: 'Address',
      latitude: 52.4,
      longitude: 16.9,
      categoryIds: ['food'],
      estimatedCostPln: 50,
      visitDurationMinutes: 30,
      isAvailable: true,
      ...patch,
    },
  });
  places.push(p.id);
  return p;
}
async function request(query: string, token = adminToken, endpoint = base) {
  const r = await fetch(endpoint + '/api/v1/admin/catalog/quality' + query, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  return {
    status: r.status,
    cache: r.headers.get('cache-control'),
    body: (await r.json()) as {
      data: ReturnType<typeof inspectCatalog> & {
        city: { id: string; name: string };
        generatedAt: string;
      };
      error: { code: string };
    },
  };
}
before(async () => {
  for (const role of ['ADMIN', 'USER'] as const) {
    const u = await db.user.create({
      data: {
        email: randomUUID() + '@example.test',
        passwordHash: 'not-a-real-password',
        displayName: 'Quality test',
        role,
      },
    });
    users.push(u.id);
    const token = await issuePreviewToken(u.id, secret);
    if (role === 'ADMIN') adminToken = token;
    else userToken = token;
  }
  ({ server, base } = await start(true));
});
after(async () => {
  if (server)
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await db.place.deleteMany({ where: { id: { in: places } } });
  await db.city.deleteMany({ where: { id: { in: cities } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});
test('quality report requires administrator before validation and disables caching', async () => {
  for (const [token, status] of [
    ['', 401],
    ['invalid', 401],
    [userToken, 403],
  ] as const) {
    const r = await request('', token);
    assert.equal(r.status, status);
    assert.equal(r.cache, 'no-store');
    assert.equal('data' in r.body, false);
  }
});
test('quality report validates city query strictly and distinguishes unknown from empty cities', async () => {
  const c = await city();
  for (const q of ['', '?cityId=', '?cityId=a&cityId=b', '?cityId[x]=a', '?cityId=a&unknown=1'])
    assert.equal((await request(q)).status, 400);
  const missing = await request('?cityId=missing-city');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'CITY_NOT_FOUND');
  const empty = await request('?cityId=' + c.id);
  assert.equal(empty.status, 200);
  assert.equal(empty.body.data.summary.places, 0);
  assert.deepEqual(empty.body.data.issues, []);
});
test('quality HTTP report scopes a city, reuses rules and does not export source details or write data', async () => {
  const c = await city(),
    other = await city();
  const a = await place(c.id, 'Cafe Łódź');
  const b = await place(c.id, '[DEMO] Café Lodz', {
    estimatedCostPln: 0,
    visitDurationMinutes: 0,
    isAvailable: false,
  });
  await place(c.id, 'Free park', { categoryIds: ['nature'], estimatedCostPln: 0 });
  const unknown = await place(c.id, 'Unknown hours');
  const outsider = await place(other.id, 'Cafe Łódź');
  await db.osmPlaceSource.create({
    data: {
      placeId: a.id,
      providerPlaceId: 'quality/' + randomUUID(),
      details: {
        privateMarker: 'do-not-export-this',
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
  await db.osmPlaceSource.create({
    data: {
      placeId: b.id,
      providerPlaceId: 'quality/' + randomUUID(),
      details: { openingSchedule: { weekly: 'invalid' } },
    },
  });
  const snapshot = () =>
    db.place.findMany({
      where: { cityId: c.id },
      include: { osmSource: true },
      orderBy: { id: 'asc' },
    });
  const before = await snapshot(),
    historyBefore = await db.placePlanningChange.count({
      where: { placeId: { in: before.map((p) => p.id) } },
    });
  const r = await request('?cityId=' + c.id);
  assert.equal(r.status, 200);
  assert.equal(r.cache, 'no-store');
  assert.equal(r.body.data.city.id, c.id);
  assert.equal(Number.isNaN(Date.parse(r.body.data.generatedAt)), false);
  assert.equal(r.body.data.summary.places, 4);
  assert.equal(r.body.data.summary.availablePlaces, 3);
  assert.equal(r.body.data.summary.placesWithIssues, 2);
  assert.equal(r.body.data.summary.availablePlacesWithIssues, 1);
  assert.deepEqual(r.body.data.summary.issueCounts, {
    FOOD_BUDGET_ZERO: 1,
    HOURS_INVALID: 1,
    HOURS_UNKNOWN: 1,
    VISIT_TIME_INVALID: 1,
  });
  assert.ok(r.body.data.issues.some((i) => i.placeId === unknown.id && i.code === 'HOURS_UNKNOWN'));
  assert.equal(r.body.data.duplicateCandidates.length, 1);
  assert.deepEqual(new Set(r.body.data.duplicateCandidates[0]!.placeIds), new Set([a.id, b.id]));
  assert.equal(JSON.stringify(r.body).includes(outsider.id), false);
  assert.equal(JSON.stringify(r.body).includes('do-not-export-this'), false);
  assert.deepEqual(await snapshot(), before);
  assert.equal(
    await db.placePlanningChange.count({ where: { placeId: { in: before.map((p) => p.id) } } }),
    historyBefore,
  );
});
test('quality report rejects city capacity overflow instead of returning a partial report', async () => {
  const c = await city();
  const data = Array.from({ length: MAX_QUALITY_PLACES + 1 }, (_, i) => ({
    id: randomUUID(),
    cityId: c.id,
    name: 'Extra ' + i,
    latitude: 52.4,
    longitude: 16.9,
    categoryIds: ['nature' as const],
    estimatedCostPln: 0,
    visitDurationMinutes: 30,
    isAvailable: false,
  }));
  places.push(...data.map((p) => p.id));
  await db.place.createMany({ data });
  const r = await request('?cityId=' + c.id);
  assert.equal(r.status, 503);
  assert.equal(r.body.error.code, 'CATALOG_CAPACITY_EXCEEDED');
  assert.equal('data' in r.body, false);
});
test('quality HTTP report enforces its separate request limit', async () => {
  const c = await city(),
    limited = await start(false);
  try {
    for (let i = 0; i < 10; i++)
      assert.equal((await request('?cityId=' + c.id, adminToken, limited.base)).status, 200);
    const r = await request('?cityId=' + c.id, adminToken, limited.base);
    assert.equal(r.status, 429);
    assert.equal(r.body.error.code, 'RATE_LIMITED');
    assert.equal(r.cache, 'no-store');
  } finally {
    await new Promise<void>((resolve, reject) =>
      limited.server.close((e) => (e ? reject(e) : resolve())),
    );
  }
});
