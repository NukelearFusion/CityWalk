import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { before, after, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { createPlacesApp, issuePreviewToken } from './app.js';
import type { PlaceDto } from './contracts.js';
import type { RouteDto, estimates } from './route-model.js';
import { connectPreviewDatabase } from './database.js';

const { prisma: db } = connectPreviewDatabase();
const secret = randomBytes(32);
const suffix = randomUUID();
let server: Server;
let base: string;
let token: string;
let userId: string;
const cityIds: string[] = [];
const routeIds: string[] = [];
let a: string;
let b: string;
let p1: PlaceDto;
let p2: PlaceDto;
let foreign: PlaceDto;
type Body<T> = { data: T; error: { code: string; issues?: { path: string }[] } };
async function request<T = RouteDto>(method: string, path: string, body?: unknown, bearer = token) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (response.status === 204 ? null : await response.json()) as Body<T>,
  };
}
const routePath = (id: string) => `/api/v1/admin/routes/${id}`;
async function detail(id: string) {
  const response = await request('GET', routePath(id));
  assert.equal(response.status, 200);
  return response.body.data;
}
async function replace(id: string, placeIds: string[]) {
  return request('PUT', routePath(id) + '/stops', { placeIds });
}
async function createPlace(
  cityId: string,
  name: string,
  categoryIds: string[],
  visitDurationMinutes: number,
  cost: number,
  isAvailable = true,
) {
  const response = await request<PlaceDto>('POST', '/api/v1/admin/places', {
    cityId,
    name,
    categoryIds,
    description: 'Description',
    address: 'Address',
    latitude: 52.4 + (name === 'Two' ? 0.001 : 0),
    longitude: 16.9,
    visitDurationMinutes,
    estimatedCostPln: cost,
    isAvailable,
  });
  assert.equal(response.status, 201);
  return response.body.data;
}
function placeBody(p: PlaceDto) {
  return {
    cityId: p.cityId,
    name: p.name,
    description: p.description,
    address: p.address,
    latitude: p.latitude,
    longitude: p.longitude,
    categoryIds: p.categoryIds,
    visitDurationMinutes: p.visitDurationMinutes,
    estimatedCostPln: p.estimatedCostPln,
    isAvailable: p.isAvailable!,
    imageUrl: p.imageUrl,
  };
}
before(async () => {
  for (const n of [1, 2])
    cityIds.push(
      (
        await db.city.create({
          data: {
            name: `Route API test ${n}`,
            slug: `route-api-${n}-${suffix}`,
            country: 'Polska',
            centerLatitude: 52.4,
            centerLongitude: 16.9,
          },
        })
      ).id,
    );
  userId = (
    await db.user.create({
      data: {
        email: `routes-${suffix}@example.invalid`,
        displayName: 'Preview tester',
        passwordHash: 'disabled-test-login',
        role: 'ADMIN',
        tokensValidFrom: new Date(0),
      },
    })
  ).id;
  token = await issuePreviewToken(userId, secret);
  await new Promise<void>((resolve, reject) => {
    server = createPlacesApp(db, secret, true).listen(0, '127.0.0.1', () => resolve());
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
  p1 = await createPlace(cityIds[0]!, 'One', ['food', 'sightseeing'], 20, 10);
  p2 = await createPlace(cityIds[0]!, 'Two', ['nature'], 30, 5);
  foreign = await createPlace(cityIds[1]!, 'Other city', ['food'], 15, 3);
});
after(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  await db.$transaction(async (tx) => {
    await tx.routeStop.deleteMany({ where: { routeId: { in: routeIds } } });
    await tx.route.deleteMany({ where: { id: { in: routeIds } } });
    await tx.place.deleteMany({ where: { cityId: { in: cityIds } } });
    await tx.city.deleteMany({ where: { id: { in: cityIds } } });
    if (userId) await tx.user.delete({ where: { id: userId } });
  });
  await db.$disconnect();
});
describe('Canonical preview route membership HTTP + PostgreSQL', () => {
  it('requires auth and strict query validation', async () => {
    assert.equal((await request('GET', '/api/v1/admin/routes', undefined, '')).status, 401);
    assert.equal((await request('GET', '/api/v1/admin/routes?page=1')).status, 400);
  });
  it('creates empty drafts without fabricated routed statistics', async () => {
    for (const title of ['Route A', 'Route B']) {
      const response = await request('POST', '/api/v1/admin/routes', {
        cityId: cityIds[0],
        title,
        shortDescription: 'Short',
        description: 'Description',
      });
      assert.equal(response.status, 201);
      const route = response.body.data;
      routeIds.push(route.id);
      assert.equal(route.status, 'draft');
      assert.deepEqual(route.stops, []);
      assert.deepEqual(route.categoryIds, []);
      assert.equal(route.statistics, null);
      assert.equal(route.geometry, null);
    }
    [a, b] = routeIds as [string, string];
  });
  it('adds ordered canonical Places and derives the multi-category union', async () => {
    const response = await replace(a, [p1.id, p2.id]);
    assert.equal(response.status, 200);
    assert.deepEqual(
      response.body.data.stops.map((s) => [s.position, s.place.id]),
      [
        [1, p1.id],
        [2, p2.id],
      ],
    );
    assert.deepEqual(response.body.data.categoryIds, ['sightseeing', 'food', 'nature']);
  });
  it('walking preview requires auth, rejects bodies and leaves missing-key calculations unsaved', async () => {
    const path = routePath(a) + '/walking-preview';
    assert.equal((await request('POST', path, undefined, '')).status, 401);
    assert.equal((await request('POST', path, {})).status, 400);
    const previous = process.env.ORS_API_KEY;
    delete process.env.ORS_API_KEY;
    try {
      const response = await request('POST', path);
      assert.equal(response.status, 503);
      assert.equal(response.body.error.code, 'ROUTING_NOT_CONFIGURED');
      assert.equal((await detail(a)).geometry, null);
      assert.equal((await detail(a)).status, 'draft');
    } finally {
      if (previous === undefined) delete process.env.ORS_API_KEY;
      else process.env.ORS_API_KEY = previous;
    }
  });
  it('reorders without replacing retained membership IDs', async () => {
    const before = await db.routeStop.findMany({ where: { routeId: a } });
    const ids = new Map(before.map((s) => [s.placeId, s.id]));
    assert.equal((await replace(a, [p2.id, p1.id])).status, 200);
    const after = await db.routeStop.findMany({
      where: { routeId: a },
      orderBy: { position: 'asc' },
    });
    assert.deepEqual(
      after.map((s) => s.placeId),
      [p2.id, p1.id],
    );
    assert.ok(after.every((s) => ids.get(s.placeId) === s.id));
  });
  it('treats the same ordered list as a no-op', async () => {
    const before = await db.routeStop.findMany({ where: { routeId: a }, orderBy: { id: 'asc' } });
    const routeBefore = await db.route.findUniqueOrThrow({ where: { id: a } });
    assert.equal((await replace(a, [p2.id, p1.id])).status, 200);
    assert.deepEqual(
      await db.routeStop.findMany({ where: { routeId: a }, orderBy: { id: 'asc' } }),
      before,
    );
    assert.deepEqual(await db.route.findUniqueOrThrow({ where: { id: a } }), routeBefore);
  });
  it('permits an unavailable Place in a draft', async () => {
    const place = await createPlace(cityIds[0]!, 'Unavailable', [], 0, 0, false);
    const response = await replace(a, [p2.id, p1.id, place.id]);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.stops[2]?.place.isAvailable, false);
    assert.equal((await replace(a, [p2.id, p1.id])).status, 200);
    assert.ok(await db.place.findUnique({ where: { id: place.id } }));
  });
  it('rejects duplicate and unknown fields before changing membership', async () => {
    const before = await detail(a);
    assert.equal((await replace(a, [p1.id, p1.id])).status, 400);
    assert.equal(
      (await request('PUT', routePath(a) + '/stops', { placeIds: [p1.id], extra: true })).status,
      400,
    );
    assert.deepEqual(await detail(a), before);
  });
  it('reports missing references with an indexed field and leaves all stops unchanged', async () => {
    const before = await detail(a);
    const response = await replace(a, [p1.id, 'missing_place']);
    assert.equal(response.status, 422);
    assert.equal(response.body.error.code, 'PLACE_NOT_FOUND');
    assert.equal(response.body.error.issues?.[0]?.path, 'placeIds.1');
    assert.deepEqual(await detail(a), before);
  });
  it('rejects cross-city membership atomically', async () => {
    const before = await detail(a);
    const response = await replace(a, [p1.id, foreign.id]);
    assert.equal(response.status, 422);
    assert.equal(response.body.error.code, 'PLACE_CITY_MISMATCH');
    assert.equal(response.body.error.issues?.[0]?.path, 'placeIds.1');
    assert.deepEqual(await detail(a), before);
  });
  it('shares one Place across two routes', async () => {
    assert.equal((await replace(b, [p1.id])).status, 200);
    assert.equal((await detail(a)).stops[1]?.place.id, p1.id);
    assert.equal((await detail(b)).stops[0]?.place.id, p1.id);
  });
  it('updates embedded content/category unions in both routes without invalidating safe-only stats', async () => {
    await db.route.updateMany({
      where: { id: { in: [a, b] } },
      data: { distanceMeters: 777, durationMinutes: 888 },
    });
    const response = await request<PlaceDto>('PUT', `/api/v1/admin/places/${p1.id}`, {
      ...placeBody(p1),
      name: 'Shared edit',
      categoryIds: ['entertainment', 'food'],
    });
    assert.equal(response.status, 200);
    p1 = response.body.data;
    assert.deepEqual((await detail(a)).categoryIds, ['food', 'entertainment', 'nature']);
    assert.deepEqual((await detail(b)).categoryIds, ['food', 'entertainment']);
    assert.equal((await detail(a)).stops[1]?.place.name, 'Shared edit');
    assert.equal((await detail(b)).stops[0]?.place.name, 'Shared edit');
    assert.ok(
      (await db.route.findMany({ where: { id: { in: [a, b] } } })).every(
        (r) => r.distanceMeters === 777 && r.durationMinutes === 888,
      ),
    );
  });
  it('returns clearly labelled estimates with correct visits/cost, not fake geometry', async () => {
    const response = await request<ReturnType<typeof estimates>>(
      'GET',
      routePath(a) + '/estimates',
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.data.source, 'straight_line_estimate');
    assert.equal(response.body.data.visitDurationMinutes, 50);
    assert.equal(response.body.data.estimatedCostPln, 15);
    assert.equal(response.body.data.stopCount, 2);
    assert.equal(
      response.body.data.totalDurationMinutes,
      response.body.data.walkingDurationMinutes + 50,
    );
    const route = await detail(a);
    assert.equal(route.statistics, null);
    assert.equal(route.geometry, null);
  });
  it('blocks metadata, membership, deletion and routing-relevant Place changes on published dependencies', async () => {
    await db.route.update({ where: { id: b }, data: { status: 'PUBLISHED' } });
    for (const response of [
      await replace(b, []),
      await request('DELETE', routePath(b)),
      await request('PUT', routePath(b), {
        cityId: cityIds[0],
        title: 'blocked',
        shortDescription: '',
        description: '',
      }),
    ]) {
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, 'ROUTE_PUBLISHED');
    }
    const before = await detail(a);
    const response = await request<PlaceDto>('PUT', `/api/v1/admin/places/${p1.id}`, {
      ...placeBody(p1),
      visitDurationMinutes: 45,
      name: 'Must not apply',
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'PLACE_IN_PUBLISHED_ROUTE');
    assert.deepEqual(await detail(a), before);
  });
  it('propagates a safe category edit to draft and published routes without invalidating statistics', async () => {
    const before = await db.route.findUniqueOrThrow({ where: { id: b } });
    const changed = await request<PlaceDto>('PUT', `/api/v1/admin/places/${p1.id}`, {
      ...placeBody(p1),
      name: 'Published safe edit',
      categoryIds: ['sightseeing', 'nature'],
    });
    assert.equal(changed.status, 200);
    p1 = changed.body.data;
    assert.deepEqual((await detail(a)).categoryIds, ['sightseeing', 'nature']);
    assert.deepEqual((await detail(b)).categoryIds, ['sightseeing', 'nature']);
    assert.equal((await detail(b)).stops[0]?.place.name, 'Published safe edit');
    const after = await db.route.findUniqueOrThrow({ where: { id: b } });
    assert.equal(after.status, 'PUBLISHED');
    assert.equal(after.distanceMeters, before.distanceMeters);
    assert.equal(after.durationMinutes, before.durationMinutes);
  });

  it('unpublishes repeat-safely, then permits a shared routing edit with coherent estimates', async () => {
    assert.equal((await request('POST', routePath(b) + '/unpublish')).status, 200);
    const before = await db.route.findUniqueOrThrow({ where: { id: b } });
    assert.equal((await request('POST', routePath(b) + '/unpublish')).status, 200);
    assert.deepEqual(await db.route.findUniqueOrThrow({ where: { id: b } }), before);
    const changed = await request<PlaceDto>('PUT', `/api/v1/admin/places/${p1.id}`, {
      ...placeBody(p1),
      visitDurationMinutes: 45,
      estimatedCostPln: 9,
    });
    assert.equal(changed.status, 200);
    p1 = changed.body.data;
    const x = await request<ReturnType<typeof estimates>>('GET', routePath(a) + '/estimates');
    const y = await request<ReturnType<typeof estimates>>('GET', routePath(b) + '/estimates');
    assert.equal(x.body.data.visitDurationMinutes, 75);
    assert.equal(x.body.data.estimatedCostPln, 14);
    assert.equal(y.body.data.visitDurationMinutes, 45);
    assert.equal(y.body.data.estimatedCostPln, 9);
    const stored = await db.route.findMany({ where: { id: { in: [a, b] } } });
    assert.ok(stored.every((r) => r.distanceMeters === 0 && r.durationMinutes === 0));
    assert.equal(stored.find((r) => r.id === a)?.costPln, 14);
    assert.equal(stored.find((r) => r.id === b)?.costPln, 9);
  });
  it('serializes competing reorders without duplicate positions or lost membership IDs', async () => {
    const ids = (await db.routeStop.findMany({ where: { routeId: a } })).map((s) => s.id).sort();
    const results = await Promise.all([replace(a, [p1.id, p2.id]), replace(a, [p2.id, p1.id])]);
    assert.ok(
      results.every((r) => r.status === 200),
      JSON.stringify(results),
    );
    const rows = await db.routeStop.findMany({
      where: { routeId: a },
      orderBy: { position: 'asc' },
    });
    assert.deepEqual(
      rows.map((s) => s.position),
      [1, 2],
    );
    assert.deepEqual(rows.map((s) => s.id).sort(), ids);
  });
  it('removes membership without deleting Places or the other route link', async () => {
    assert.equal((await replace(a, [p2.id])).status, 200);
    assert.ok(await db.place.findUnique({ where: { id: p1.id } }));
    assert.equal((await detail(b)).stops[0]?.place.id, p1.id);
    assert.equal((await request<PlaceDto>('DELETE', `/api/v1/admin/places/${p1.id}`)).status, 409);
  });
  it('allows empty drafts and city changes only after all stops are removed', async () => {
    const body = { cityId: cityIds[1], title: 'Moved', shortDescription: '', description: '' };
    assert.equal((await request('PUT', routePath(b), body)).body.error.code, 'ROUTE_CITY_CONFLICT');
    assert.equal((await replace(b, [])).status, 200);
    assert.equal((await request('PUT', routePath(b), body)).status, 200);
    assert.deepEqual((await detail(b)).stops, []);
  });
  it('deletes a draft route and its memberships while retaining canonical Places', async () => {
    assert.equal((await request('DELETE', routePath(a))).status, 204);
    assert.ok(await db.place.findUnique({ where: { id: p2.id } }));
    assert.equal(await db.routeStop.count({ where: { routeId: a } }), 0);
    assert.equal((await request('GET', routePath(a))).status, 404);
  });
});
