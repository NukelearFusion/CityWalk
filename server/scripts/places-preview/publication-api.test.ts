import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { connectPreviewDatabase } from './database.js';
import { createPlacesApp, issuePreviewToken } from './app.js';
import { ApiError } from './contracts.js';
import { replaceMembership, type RouteDto } from './route-model.js';
import type { WalkingProvider } from './walking.js';
const { prisma: db } = connectPreviewDatabase();
const secret = randomBytes(32);
let server: Server, base: string, token: string, cityId: string, userId: string;
const routes: string[] = [],
  places: string[] = [];
let calls = 0;
let action: (() => Promise<void>) | undefined;
let failure = false;
const provider: WalkingProvider = async (ps) => {
  calls++;
  if (action) await action();
  if (failure) throw new ApiError(503, 'ROUTING_UNAVAILABLE', 'Service unavailable');
  const visit = ps.reduce((n, p) => n + p.visitDurationMinutes, 0);
  return {
    source: 'openrouteservice',
    geometry: { type: 'LineString', coordinates: ps.map((p) => [p.longitude, p.latitude]) },
    statistics: {
      distanceMeters: 1250,
      walkingDurationMinutes: 17,
      visitDurationMinutes: visit,
      totalDurationMinutes: visit + 17,
      estimatedCostPln: ps.reduce((n, p) => n + p.estimatedCostPln, 0),
      stopCount: ps.length,
    },
  };
};
async function request(method: string, path: string, body?: unknown, authenticated = true) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(authenticated ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: r.status,
    body: (await r.json()) as { data: RouteDto; error: { code: string } },
  };
}
const path = (id: string) => '/api/v1/admin/routes/' + id;
async function fixture() {
  const route = await db.route.create({
    data: {
      cityId,
      slug: randomUUID(),
      name: 'Walking test',
      summary: 'Summary',
      description: 'Description',
      category: 'HISTORICAL',
    },
  });
  routes.push(route.id);
  const ps: string[] = [];
  for (let i = 0; i < 2; i++) {
    const p = await db.place.create({
      data: {
        cityId,
        name: 'Test Place',
        description: 'Description',
        address: 'Address',
        latitude: 52.4 + i * 0.001,
        longitude: 16.9,
        categoryIds: ['sightseeing'],
        isAvailable: true,
        visitDurationMinutes: 10,
        estimatedCostPln: 3,
      },
    });
    places.push(p.id);
    ps.push(p.id);
  }
  await db.$transaction((tx) => replaceMembership(tx, route.id, ps), {
    isolationLevel: 'Serializable',
  });
  return { id: route.id, ps };
}
before(async () => {
  cityId = (
    await db.city.create({
      data: {
        name: 'Publication test',
        slug: randomUUID(),
        country: 'Polska',
        centerLatitude: 52.4,
        centerLongitude: 16.9,
      },
    })
  ).id;
  userId = (
    await db.user.create({
      data: {
        email: randomUUID() + '@example.invalid',
        displayName: 'Test',
        passwordHash: 'disabled',
        role: 'ADMIN',
        tokensValidFrom: new Date(0),
      },
    })
  ).id;
  token = await issuePreviewToken(userId, secret);
  await new Promise<void>((resolve) => {
    server = createPlacesApp(db, secret, true, provider).listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await db.route.deleteMany({ where: { id: { in: routes } } });
  await db.place.deleteMany({ where: { id: { in: places } } });
  await db.city.delete({ where: { id: cityId } });
  await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
});
test('publication requires auth and bodyless requests', async () => {
  const f = await fixture();
  assert.equal((await request('POST', path(f.id) + '/publish', undefined, false)).status, 401);
  assert.equal((await request('POST', path(f.id) + '/publish', {})).status, 400);
});
test('persists geometry/statistics, exposes only public fields and republishes idempotently', async () => {
  const f = await fixture();
  const before = calls;
  assert.equal((await request('GET', '/api/v1/routes/' + f.id, undefined, false)).status, 404);
  const r = await request('POST', path(f.id) + '/publish');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'published');
  assert.equal(r.body.data.statistics?.totalDurationMinutes, 37);
  const stored = await db.route.findUniqueOrThrow({ where: { id: f.id } });
  assert.ok(stored.walkingSnapshot);
  assert.equal(stored.durationMinutes, 37);
  const publicRoute = await request('GET', '/api/v1/routes/' + f.id, undefined, false);
  assert.equal(publicRoute.status, 200);
  assert.equal('isAvailable' in publicRoute.body.data.stops[0]!.place, false);
  assert.equal('provider' in publicRoute.body.data.stops[0]!.place, false);
  assert.equal((await request('POST', path(f.id) + '/publish')).status, 200);
  assert.equal(calls, before + 1);
});
test('unpublish hides public route and preserves reusable calculation', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  const before = calls;
  await request('POST', path(f.id) + '/unpublish');
  assert.equal((await request('GET', '/api/v1/routes/' + f.id, undefined, false)).status, 404);
  assert.ok((await request('GET', path(f.id))).body.data.geometry);
  assert.equal((await request('POST', path(f.id) + '/publish')).status, 200);
  assert.equal(calls, before);
});
test('unavailable Places and incomplete content block publication without provider call', async () => {
  const f = await fixture();
  const before = calls;
  await db.place.update({ where: { id: f.ps[0] }, data: { isAvailable: false } });
  let r = await request('POST', path(f.id) + '/publish');
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'ROUTE_NOT_READY');
  await db.place.update({ where: { id: f.ps[0] }, data: { isAvailable: true } });
  await db.route.update({ where: { id: f.id }, data: { description: '' } });
  r = await request('POST', path(f.id) + '/publish');
  assert.equal(r.status, 422);
  assert.equal(calls, before);
});
test('provider failure leaves draft unchanged', async () => {
  const f = await fixture();
  failure = true;
  try {
    assert.equal((await request('POST', path(f.id) + '/publish')).status, 503);
  } finally {
    failure = false;
  }
  const r = await db.route.findUniqueOrThrow({ where: { id: f.id } });
  assert.equal(r.status, 'DRAFT');
  assert.equal(r.walkingSnapshot, null);
});
test('concurrent Place edits reject stale provider result atomically', async () => {
  const f = await fixture();
  action = async () => {
    await db.place.update({ where: { id: f.ps[0] }, data: { visitDurationMinutes: 25 } });
  };
  try {
    const r = await request('POST', path(f.id) + '/publish');
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'ROUTE_CHANGED');
  } finally {
    action = undefined;
  }
  const r = await db.route.findUniqueOrThrow({ where: { id: f.id } });
  assert.equal(r.status, 'DRAFT');
  assert.equal(r.walkingSnapshot, null);
});
test('concurrent membership reorder rejects stale provider result', async () => {
  const f = await fixture();
  action = async () => {
    assert.equal(
      (await request('PUT', path(f.id) + '/stops', { placeIds: [...f.ps].reverse() })).status,
      200,
    );
  };
  try {
    assert.equal((await request('POST', path(f.id) + '/publish')).status, 409);
  } finally {
    action = undefined;
  }
  assert.equal((await db.route.findUniqueOrThrow({ where: { id: f.id } })).status, 'DRAFT');
});
test('membership changes clear persisted calculation and require new routing', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  await request('POST', path(f.id) + '/unpublish');
  const before = calls;
  await request('PUT', path(f.id) + '/stops', { placeIds: [...f.ps].reverse() });
  assert.equal((await request('GET', path(f.id))).body.data.geometry, null);
  assert.equal((await request('POST', path(f.id) + '/publish')).status, 200);
  assert.equal(calls, before + 1);
});

test('safe Place edits preserve published geometry; draft routing edits clear it', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  const p = await db.place.findUniqueOrThrow({ where: { id: f.ps[0] } });
  const body = {
    cityId: p.cityId,
    name: p.name,
    description: p.description,
    address: p.address,
    latitude: p.latitude,
    longitude: p.longitude,
    categoryIds: p.categoryIds,
    visitDurationMinutes: p.visitDurationMinutes,
    estimatedCostPln: p.estimatedCostPln,
    imageUrl: p.imageUrl,
    isAvailable: p.isAvailable,
  };
  assert.equal(
    (await request('PUT', '/api/v1/admin/places/' + p.id, { ...body, name: 'Safe new name' }))
      .status,
    200,
  );
  assert.ok((await request('GET', path(f.id))).body.data.geometry);
  assert.equal(
    (await request('PUT', '/api/v1/admin/places/' + p.id, { ...body, visitDurationMinutes: 30 }))
      .status,
    409,
  );
  await request('POST', path(f.id) + '/unpublish');
  assert.equal(
    (await request('PUT', '/api/v1/admin/places/' + p.id, { ...body, visitDurationMinutes: 30 }))
      .status,
    200,
  );
  const detail = await request('GET', path(f.id));
  assert.equal(detail.body.data.geometry, null);
  assert.equal(detail.body.data.statistics, null);
  assert.equal((await db.route.findUniqueOrThrow({ where: { id: f.id } })).walkingSnapshot, null);
});

async function list(query = '') {
  const r = await fetch(base + '/api/v1/routes' + query);
  return { status: r.status, body: (await r.json()) as { data: RouteDto[] } };
}
test('public list returns compact summaries in stable title/ID order and matches detail stats', async () => {
  const first = await fixture(),
    second = await fixture();
  for (const f of [first, second])
    assert.equal((await request('POST', path(f.id) + '/publish')).status, 200);
  const r = await list('?cityId=' + cityId);
  assert.equal(r.status, 200);
  const selected = r.body.data.filter((row) => [first.id, second.id].includes(row.id));
  assert.deepEqual(
    selected.map((row) => row.id),
    [first.id, second.id].sort(),
  );
  for (const row of selected) {
    assert.deepEqual(
      Object.keys(row).sort(),
      ['id', 'city', 'title', 'shortDescription', 'imageUrl', 'categoryIds', 'statistics'].sort(),
    );
    assert.deepEqual(
      row.statistics,
      (await request('GET', '/api/v1/routes/' + row.id, undefined, false)).body.data.statistics,
    );
  }
  assert.deepEqual((await list('?cityId=unknown_city')).body.data, []);
  assert.ok((await list()).body.data.some((row) => row.id === first.id));
});
test('public list and detail hide drafts, legacy imports, stale calculations and incomplete routes', async () => {
  const draft = await fixture(),
    legacy = await fixture(),
    stale = await fixture(),
    incomplete = await fixture();
  await db.route.update({ where: { id: legacy.id }, data: { status: 'PUBLISHED' } });
  await request('POST', path(stale.id) + '/publish');
  await db.place.update({ where: { id: stale.ps[0] }, data: { visitDurationMinutes: 41 } });
  await request('POST', path(incomplete.id) + '/publish');
  await db.route.update({ where: { id: incomplete.id }, data: { description: '' } });
  const ids = [draft.id, legacy.id, stale.id, incomplete.id];
  assert.ok((await list('?cityId=' + cityId)).body.data.every((row) => !ids.includes(row.id)));
  for (const id of ids)
    assert.equal((await request('GET', '/api/v1/routes/' + id, undefined, false)).status, 404);
});
test('public list rejects unsupported, repeated, nested and empty query parameters', async () => {
  for (const query of [
    '?page=1',
    '?limit=20',
    '?search=test',
    '?cityId=',
    '?cityId=a&cityId=b',
    '?cityId[x]=a',
    '?cityId=bad%20id',
  ])
    assert.equal((await list(query)).status, 400, query);
});
test('unpublish removes route from list immediately', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  assert.ok((await list('?cityId=' + cityId)).body.data.some((row) => row.id === f.id));
  await request('POST', path(f.id) + '/unpublish');
  assert.ok((await list('?cityId=' + cityId)).body.data.every((row) => row.id !== f.id));
});
test('public list hides a stored snapshot with inconsistent visit statistics', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  const route = await db.route.findUniqueOrThrow({ where: { id: f.id } });
  const snapshot = route.walkingSnapshot as Record<string, unknown>;
  const statistics = snapshot.statistics as Record<string, number>;
  await db.route.update({
    where: { id: f.id },
    data: {
      walkingSnapshot: {
        ...snapshot,
        statistics: { ...statistics, visitDurationMinutes: 999, totalDurationMinutes: 1016 },
      },
    },
  });
  assert.ok((await list('?cityId=' + cityId)).body.data.every((row) => row.id !== f.id));
  assert.equal((await request('GET', '/api/v1/routes/' + f.id, undefined, false)).status, 404);
});

test('cities count only publicly readable routes and allow local browser CORS', async () => {
  const f = await fixture();
  await request('POST', path(f.id) + '/publish');
  const r = await fetch(base + '/api/v1/cities', { headers: { Origin: 'http://localhost:8082' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:8082');
  const { data: cities } = (await r.json()) as {
    data: Record<string, unknown>[];
  };
  const city = cities.find((c) => c.id === cityId)!;
  assert.deepEqual(Object.keys(city).sort(), [
    'centerLatitude',
    'centerLongitude',
    'description',
    'id',
    'name',
  ]);
  const denied = await fetch(base + '/api/v1/cities', {
    headers: { Origin: 'https://untrusted.invalid' },
  });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  const options = await fetch(base + '/api/v1/routes', {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:8082',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'accept',
    },
  });
  assert.equal(options.status, 204);
  assert.equal((await fetch(base + '/api/v1/cities?unexpected=1')).status, 400);
});
