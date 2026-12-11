import { planningDto } from './planning.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import process from 'node:process';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { SignJWT } from 'jose';
import { createPlacesApp, issuePreviewToken, type PlaceDto } from './app.js';
import { connectPreviewDatabase } from './database.js';

const { prisma: db } = connectPreviewDatabase();
const secret = randomBytes(32);
let server: Server;
let base: string;
let cityId: string;
let adminToken: string;
let regularToken: string;
const userIds: string[] = [];
const suffix = randomUUID();
let linkedId: string;
let routeId: string;
type TestBody<T> = { data: T; error: { code: string } };
const request = async <T = PlaceDto>(
  method: string,
  path: string,
  body?: unknown,
  token: string | undefined = adminToken,
) => {
  if (
    method === 'PATCH' &&
    path.endsWith('/planning') &&
    body &&
    typeof body === 'object' &&
    !('expectedRevision' in body)
  ) {
    const p = await db.place.findUnique({
      where: { id: path.split('/')[5] },
      include: { osmSource: true },
    });
    body = {
      ...body,
      expectedRevision: p?.osmSource
        ? planningDto(p, p.osmSource.details).revision
        : '0'.repeat(64),
    };
  }
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (response.status === 204 ? null : await response.json()) as TestBody<T>,
    cache: response.headers.get('cache-control'),
  };
};
const payload = () => ({
  cityId,
  name: ' Preview Place ',
  description: ' Description ',
  address: ' Address ',
  latitude: 52.4,
  longitude: 16.9,
  categoryIds: ['food', 'sightseeing'],
  visitDurationMinutes: 30,
  estimatedCostPln: 10,
  isAvailable: true,
  imageUrl: 'https://example.com/place.jpg',
});
async function create(body = payload()) {
  const response = await request('POST', '/api/v1/admin/places', body);
  assert.equal(response.status, 201);
  return response.body.data;
}
before(async () => {
  await db.$connect();
  cityId = (
    await db.city.create({
      data: {
        name: 'API test city',
        slug: 'api-' + suffix,
        country: 'Polska',
        centerLatitude: 52.4,
        centerLongitude: 16.9,
      },
    })
  ).id;
  for (const role of ['ADMIN', 'USER'] as const) {
    const user = await db.user.create({
      data: {
        email: `${role}-${suffix}@example.invalid`,
        displayName: 'Test',
        passwordHash: 'disabled-test-account',
        role,
        tokensValidFrom: new Date(0),
      },
    });
    userIds.push(user.id);
  }
  adminToken = await issuePreviewToken(userIds[0]!, secret);
  regularToken = await issuePreviewToken(userIds[1]!, secret);
  await new Promise<void>((resolve, reject) => {
    server = createPlacesApp(db, secret, true).listen(0, '127.0.0.1', () => resolve());
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  if (cityId) {
    await db.$transaction(async (tx) => {
      await tx.routeStop.deleteMany({ where: { route: { cityId } } });
      await tx.route.deleteMany({ where: { cityId } });
      await tx.place.deleteMany({ where: { cityId } });
      await tx.city.delete({ where: { id: cityId } });
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    });
  }
  await db.placePlanningChange.deleteMany({ where: { actorId: { in: userIds } } });
  await db.$disconnect();
});
describe('Places preview HTTP + PostgreSQL', () => {
  it('refuses the active database before constructing a client', () => {
    const original = process.env.PLACES_PREVIEW_DATABASE;
    process.env.PLACES_PREVIEW_DATABASE = 'citywalk';
    try {
      assert.throws(() => connectPreviewDatabase(), /preview database names/);
    } finally {
      if (original === undefined) delete process.env.PLACES_PREVIEW_DATABASE;
      else process.env.PLACES_PREVIEW_DATABASE = original;
    }
  });

  it('requires bearer auth for admin methods and returns no-store', async () => {
    const result = await request('GET', '/api/v1/admin/places', undefined, '');
    assert.equal(result.status, 401);
    assert.equal(result.cache, 'no-store');
  });
  it('rejects a regular user', async () => {
    assert.equal(
      (await request('GET', '/api/v1/admin/places', undefined, regularToken)).status,
      403,
    );
  });
  it('rejects invalid, expired and non-preview tokens', async () => {
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userIds[0]!)
      .setIssuer('citywalk-places-preview')
      .setAudience('citywalk-places-preview')
      .setExpirationTime(1)
      .sign(secret);
    const other = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userIds[0]!)
      .setIssuer('citywalk-api')
      .setAudience('citywalk-client')
      .setExpirationTime('15m')
      .sign(secret);
    for (const token of ['invalid', expired, other])
      assert.equal((await request('GET', '/api/v1/admin/places', undefined, token)).status, 401);
  });
  it('checks current DB role and account state on every request', async () => {
    await db.user.update({ where: { id: userIds[0]! }, data: { isActive: false } });
    assert.equal((await request('GET', '/api/v1/admin/places')).status, 401);
    await db.user.update({
      where: { id: userIds[0]! },
      data: { isActive: true, mustChangePassword: true },
    });
    assert.equal((await request('GET', '/api/v1/admin/places')).status, 403);
    await db.user.update({ where: { id: userIds[0]! }, data: { mustChangePassword: false } });
  });
  it('creates a normalized Place and exposes only public fields anonymously', async () => {
    const place = await create();
    linkedId = place.id;
    assert.equal(place.name, 'Preview Place');
    assert.equal(place.description, 'Description');
    assert.deepEqual(place.categoryIds, ['sightseeing', 'food']);
    const result = await request('GET', `/api/v1/places/${place.id}`, undefined, '');
    assert.equal(result.status, 200);
    assert.equal(result.body.data.id, place.id);
    for (const field of ['providerIdentity', 'isAvailable', 'legacySourceStopId', 'createdAt'])
      assert.equal(field in result.body.data, false);
  });
  it('allows incomplete unavailable Places but hides them publicly', async () => {
    const place = await create({
      ...payload(),
      isAvailable: false,
      description: '',
      address: '',
      categoryIds: [],
    });
    assert.equal((await request('GET', `/api/v1/places/${place.id}`, undefined, '')).status, 404);
    assert.equal((await request('GET', `/api/v1/admin/places/${place.id}`)).status, 200);
  });
  it('requires complete content when availability is enabled', async () => {
    for (const body of [
      { ...payload(), description: ' ' },
      { ...payload(), address: ' ' },
      { ...payload(), categoryIds: [] },
    ])
      assert.equal((await request('POST', '/api/v1/admin/places', body)).status, 400);
  });
  it('rejects numeric strings, unknown fields, duplicate categories and unsafe image URLs', async () => {
    const invalid = [
      { ...payload(), latitude: '52.4' },
      { ...payload(), estimatedCostPln: '10' },
      { ...payload(), role: 'admin' },
      { ...payload(), categoryIds: ['food', 'food'] },
      { ...payload(), imageUrl: 'http://example.com/a.jpg' },
      { ...payload(), visitDurationMinutes: 481 },
      { ...payload(), estimatedCostPln: 2001 },
    ];
    for (const body of invalid)
      assert.equal((await request('POST', '/api/v1/admin/places', body)).status, 400);
  });
  it('returns CITY_NOT_SUPPORTED without inserting a Place', async () => {
    const before = await db.place.count();
    const result = await request('POST', '/api/v1/admin/places', {
      ...payload(),
      cityId: 'missing_city',
    });
    assert.equal(result.status, 422);
    assert.equal(result.body.error.code, 'CITY_NOT_SUPPORTED');
    assert.equal(await db.place.count(), before);
  });
  it('lists all available and unavailable Places and rejects query filters', async () => {
    const result = await request<PlaceDto[]>('GET', '/api/v1/admin/places');
    assert.equal(result.status, 200);
    assert.ok(result.body.data.some((p) => p.isAvailable === false));
    assert.equal((await request('GET', '/api/v1/admin/places?page=1')).status, 400);
  });
  it('replaces full fields, clears omitted imageUrl and preserves provider identity', async () => {
    const body = payload();
    const { imageUrl: _image, ...withoutImage } = body;
    const result = await request('PUT', `/api/v1/admin/places/${linkedId}`, withoutImage);
    assert.equal(result.status, 200);
    assert.equal(result.body.data.imageUrl, null);
    assert.equal(result.body.data.providerIdentity, null);
    assert.equal(
      (await request('PUT', `/api/v1/admin/places/${linkedId}`, { name: 'partial' })).status,
      400,
    );
  });
  it('does not permit changing city identity', async () => {
    const before = await db.place.findUniqueOrThrow({ where: { id: linkedId } });
    const result = await request('PUT', `/api/v1/admin/places/${linkedId}`, {
      ...payload(),
      cityId: 'another_city',
      name: 'must not apply',
    });
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'PLACE_CITY_CONFLICT');
    assert.deepEqual(await db.place.findUniqueOrThrow({ where: { id: linkedId } }), before);
  });
  it('blocks referenced Place deletion for published and draft routes', async () => {
    const route = await db.route.create({
      data: {
        cityId,
        slug: 'test-route-' + suffix,
        name: 'Test route',
        category: 'FOOD',
        status: 'PUBLISHED',
        distanceMeters: 100,
        durationMinutes: 40,
        stopCount: 1,
        costPln: 10,
      },
    });
    routeId = route.id;
    await db.routeStop.create({
      data: {
        routeId,
        placeId: linkedId,
        position: 1,
        name: 'Legacy test',
        latitude: 52.4,
        longitude: 16.9,
        visitMinutes: 30,
      },
    });
    for (const status of ['PUBLISHED', 'DRAFT'] as const) {
      await db.route.update({ where: { id: routeId }, data: { status } });
      const result = await request('DELETE', `/api/v1/admin/places/${linkedId}`);
      assert.equal(result.status, 409);
      assert.equal(result.body.error.code, 'PLACE_IN_USE');
    }
    await db.route.update({ where: { id: routeId }, data: { status: 'PUBLISHED' } });
  });
  it('allows normalized metadata/category edits on published dependencies without changing stats', async () => {
    const before = await db.route.findUniqueOrThrow({ where: { id: routeId } });
    const result = await request('PUT', `/api/v1/admin/places/${linkedId}`, {
      ...payload(),
      name: ' Updated name ',
      categoryIds: ['nature', 'food'],
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.name, 'Updated name');
    assert.deepEqual(result.body.data.categoryIds, ['food', 'nature']);
    const after = await db.route.findUniqueOrThrow({ where: { id: routeId } });
    assert.equal(after.distanceMeters, before.distanceMeters);
    assert.equal(after.durationMinutes, before.durationMinutes);
    assert.equal(
      (await db.routeStop.findFirstOrThrow({ where: { placeId: linkedId } })).name,
      'Updated name',
    );
  });
  it('rejects every routing-relevant change atomically while a route is published', async () => {
    const before = await db.place.findUniqueOrThrow({ where: { id: linkedId } });
    for (const patch of [
      { latitude: 53 },
      { longitude: 17 },
      { visitDurationMinutes: 31 },
      { estimatedCostPln: 11 },
      { isAvailable: false },
    ]) {
      const result = await request('PUT', `/api/v1/admin/places/${linkedId}`, {
        ...payload(),
        ...patch,
        name: 'must not apply',
      });
      assert.equal(result.status, 409);
      assert.equal(result.body.error.code, 'PLACE_IN_PUBLISHED_ROUTE');
      assert.deepEqual(await db.place.findUniqueOrThrow({ where: { id: linkedId } }), before);
    }
  });
  it('updates draft-only dependencies and invalidates their stored stats atomically', async () => {
    await db.route.update({ where: { id: routeId }, data: { status: 'DRAFT' } });
    const result = await request('PUT', `/api/v1/admin/places/${linkedId}`, {
      ...payload(),
      visitDurationMinutes: 45,
    });
    assert.equal(result.status, 200);
    const stop = await db.routeStop.findFirstOrThrow({ where: { placeId: linkedId } });
    assert.equal(stop.visitMinutes, 45);
    const route = await db.route.findUniqueOrThrow({ where: { id: routeId } });
    assert.equal(route.distanceMeters, 0);
    assert.equal(route.durationMinutes, 0);
  });
  it('deletes an independent Place with a bodyless 204 and reports missing IDs', async () => {
    const place = await create();
    const result = await request('DELETE', `/api/v1/admin/places/${place.id}`);
    assert.equal(result.status, 204);
    assert.equal(result.body, null);
    assert.equal((await request('DELETE', `/api/v1/admin/places/${place.id}`)).status, 404);
    assert.equal((await request('GET', '/api/v1/places/missing', undefined, '')).status, 404);
  });
  it('serializes concurrent updates without partially applied records', async () => {
    const place = await create();
    const results = await Promise.all(
      ['One', 'Two'].map((name) =>
        request('PUT', `/api/v1/admin/places/${place.id}`, { ...payload(), name }),
      ),
    );
    assert.ok(results.every((r) => r.status === 200));
    const stored = await db.place.findUniqueOrThrow({ where: { id: place.id } });
    assert.ok(['One', 'Two'].includes(stored.name));
  });
  it('preserves a non-null provider identity and rejects provider writes', async () => {
    const place = await create();
    await db.place.update({
      where: { id: place.id },
      data: { provider: 'test-provider', providerPlaceId: suffix },
    });
    const result = await request('PUT', `/api/v1/admin/places/${place.id}`, payload());
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.data.providerIdentity, {
      provider: 'test-provider',
      providerPlaceId: suffix,
    });
    assert.equal(
      (
        await request('PUT', `/api/v1/admin/places/${place.id}`, {
          ...payload(),
          providerIdentity: null,
        })
      ).status,
      400,
    );
  });
  it('rejects bodies on DELETE before applying a deletion', async () => {
    const place = await create();
    assert.equal((await request('DELETE', `/api/v1/admin/places/${place.id}`, {})).status, 400);
    assert.ok(await db.place.findUnique({ where: { id: place.id } }));
  });
  it('protects source provenance and returns it only to preview admins', async () => {
    const place = await create();
    const path = `/api/v1/admin/places/${place.id}/source`;
    assert.equal((await request('GET', path)).status, 404);
    await db.osmPlaceSource.create({
      data: {
        placeId: place.id,
        providerPlaceId: 'test/' + place.id,
        details: { attribution: 'OSM', reviewRequired: true },
      },
    });
    assert.equal((await request('GET', path, undefined, '')).status, 401);
    assert.equal((await request('GET', path, undefined, regularToken)).status, 403);
    const result = await request<{ placeId: string }>('GET', path);
    assert.equal(result.status, 200);
    assert.equal(result.body.data.placeId, place.id);
    assert.match(result.cache ?? '', /no-store/);
    assert.equal((await request('GET', path + '?unexpected=1')).status, 400);
  });
  it('planning API authorizes admins, validates patches and preserves omitted settings', async () => {
    const p = await create();
    const path = `/api/v1/admin/places/${p.id}/planning`;
    assert.equal((await request('GET', path)).status, 409);
    await db.osmPlaceSource.create({
      data: {
        placeId: p.id,
        providerPlaceId: 'planning-test/' + p.id,
        details: { attribution: 'OSM' },
      },
    });
    assert.equal(
      (await request('PATCH', path, { foodRole: 'coffee', reviewNote: 'Review' }, '')).status,
      401,
    );
    assert.equal(
      (await request('PATCH', path, { foodRole: 'coffee', reviewNote: 'Review' }, regularToken))
        .status,
      403,
    );
    for (const patch of [
      {},
      { reviewNote: 'only note' },
      { estimatedCostPln: '50', reviewNote: 'Review' },
      { foodRole: 'bar', reviewNote: 'Review' },
      { visitDurationMinutes: 0, reviewNote: 'Review' },
      { isAvailable: true, reviewNote: 'Review' },
    ])
      assert.equal((await request('PATCH', path, patch)).status, 400);
    const hours = {
      timezone: 'Europe/Warsaw',
      weekly: Array.from({ length: 7 }, () => [[720, 1260]]),
      exceptions: { '2026-12-25': [] },
      source: 'https://example.com/hours',
      checkedOn: '2026-12-10',
    };
    for (const bad of [
      { ...hours, timezone: 'UTC' },
      { ...hours, checkedOn: '2026-02-30' },
      { ...hours, exceptions: { '2026-02-30': [] } },
      { ...hours, weekly: [[[900, 800]]] },
    ])
      assert.equal(
        (await request('PATCH', path, { openingSchedule: bad, reviewNote: 'Review' })).status,
        400,
      );
    const updated = await request<{
      foodRole: string;
      estimatedCostPln: number;
      openingSchedule: unknown;
      lastReview: { reviewedBy: string };
    }>('PATCH', path, {
      estimatedCostPln: 55,
      visitDurationMinutes: 35,
      foodRole: 'coffee',
      openingSchedule: hours,
      reviewNote: 'Checked official menu',
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.foodRole, 'coffee');
    assert.equal(updated.body.data.estimatedCostPln, 55);
    assert.ok(updated.body.data.lastReview.reviewedBy);
    const cleared = await request<{
      foodRole: string;
      estimatedCostPln: number;
      openingSchedule: unknown;
    }>('PATCH', path, { openingSchedule: null, reviewNote: 'Hours need rechecking' });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.data.openingSchedule, null);
    assert.equal(cleared.body.data.foodRole, 'coffee');
    assert.equal(cleared.body.data.estimatedCostPln, 55);
    assert.equal((await request('GET', path)).status, 200);
    assert.equal((await request('GET', path + '?x=1')).status, 400);
    const source = await db.osmPlaceSource.findUniqueOrThrow({ where: { placeId: p.id } });
    assert.equal((source.details as { attribution: string }).attribution, 'OSM');
  });
  it('planning writes block published dependencies and synchronize drafts atomically', async () => {
    await db.osmPlaceSource.create({
      data: { placeId: linkedId, providerPlaceId: 'planning-linked/' + linkedId, details: {} },
    });
    const path = `/api/v1/admin/places/${linkedId}/planning`;
    const before = await db.place.findUniqueOrThrow({ where: { id: linkedId } });
    await db.route.update({ where: { id: routeId }, data: { status: 'PUBLISHED' } });
    try {
      const blocked = await request('PATCH', path, {
        estimatedCostPln: 77,
        foodRole: 'coffee',
        reviewNote: 'Review',
      });
      assert.equal(blocked.status, 409);
      assert.deepEqual(await db.place.findUniqueOrThrow({ where: { id: linkedId } }), before);
      assert.deepEqual(
        (await db.osmPlaceSource.findUniqueOrThrow({ where: { placeId: linkedId } })).details,
        {},
      );
    } finally {
      await db.route.update({ where: { id: routeId }, data: { status: 'DRAFT' } });
    }
    assert.equal(
      (
        await request('PATCH', path, {
          estimatedCostPln: 77,
          visitDurationMinutes: 40,
          reviewNote: 'Review',
        })
      ).status,
      200,
    );
    const stop = await db.routeStop.findFirstOrThrow({ where: { placeId: linkedId } });
    assert.equal(stop.costPln, 77);
    assert.equal(stop.visitMinutes, 40);
    assert.equal(
      (await db.route.findUniqueOrThrow({ where: { id: routeId } })).walkingSnapshot,
      null,
    );
    assert.equal(
      (
        await request('PATCH', '/api/v1/admin/places/missing/planning', {
          foodRole: 'coffee',
          reviewNote: 'Review',
        })
      ).status,
      404,
    );
  });
  it('records before/after snapshots and only one concurrent writer with the same revision wins', async () => {
    const p = await create();
    await db.osmPlaceSource.create({
      data: { placeId: p.id, providerPlaceId: 'history-test/' + p.id, details: {} },
    });
    const path = `/api/v1/admin/places/${p.id}/planning`;
    const initial = await request<{ revision: string }>('GET', path);
    const missing = await fetch(base + path, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ estimatedCostPln: 55, reviewNote: 'Missing revision' }),
    });
    assert.equal(missing.status, 400);
    assert.equal(
      (await request('PUT', '/api/v1/admin/places/' + p.id, { ...payload(), estimatedCostPln: 55 }))
        .body.error.code,
      'USE_PLANNING_API',
    );

    const patch = {
      expectedRevision: initial.body.data.revision,
      estimatedCostPln: 66,
      reviewNote: 'First concurrent review',
    };
    const results = await Promise.all([
      request<{ revision: string }>('PATCH', path, patch),
      request<{ revision: string }>('PATCH', path, { ...patch, estimatedCostPln: 77 }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      results.find((r) => r.status === 409)!.body.error.code,
      'PLANNING_VERSION_CONFLICT',
    );
    const history = await request<
      { before: { estimatedCostPln: number }; after: { estimatedCostPln: number }; note: string }[]
    >('GET', path + '/history?limit=1');
    assert.equal(history.body.data.length, 1);
    assert.equal(history.body.data[0]!.before.estimatedCostPln, 10);
    assert.ok([66, 77].includes(history.body.data[0]!.after.estimatedCostPln));
    assert.equal((await request('GET', path + '/history', undefined, '')).status, 401);
    assert.equal((await request('GET', path + '/history', undefined, regularToken)).status, 403);
    assert.equal((await request('GET', path + '/history?limit=101')).status, 400);
    assert.equal((await request('GET', path + '/history?cursor=unknown')).status, 400);
    const winner = results.find((r) => r.status === 200)!;
    const second = await request('PATCH', path, {
      expectedRevision: winner.body.data.revision,
      foodRole: 'coffee',
      reviewNote: 'Second review',
    });
    assert.equal(second.status, 200);
    const page = (await fetch(base + path + '/history?limit=1', {
      headers: { Authorization: 'Bearer ' + adminToken },
    }).then((r) => r.json())) as { data: { id: string }[]; nextCursor: string };
    assert.ok(page.nextCursor);
    const next = await request<{ id: string }[]>(
      'GET',
      path + '/history?limit=1&cursor=' + page.nextCursor,
    );
    assert.equal(next.body.data.length, 1);
    assert.notEqual(next.body.data[0]!.id, page.data[0]!.id);
    await request('DELETE', '/api/v1/admin/places/' + p.id, undefined);
    assert.equal((await request('GET', path + '/history')).body.data instanceof Array, true);
  });
});
