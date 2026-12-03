import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import type { Server } from 'node:http';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/routes_no_database';
process.env.JWT_SECRET = 'routes-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'routes-test@example.com';
const { createApp } = await import('../../app.js');
const { prisma, disconnectPrisma } = await import('../../lib/prisma.js');
const originalFind = prisma.route.findMany;
const originalCount = prisma.route.count;
let server: Server;
let url: string;
let find: ReturnType<typeof mock.fn>;
before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}/api/v1/routes`;
});
beforeEach(() => {
  find = mock.fn(async () => []);
  prisma.route.findMany = find as unknown as typeof prisma.route.findMany;
  prisma.route.count = mock.fn(async () => 0) as unknown as typeof prisma.route.count;
});
after(async () => {
  prisma.route.findMany = originalFind;
  prisma.route.count = originalCount;
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  await disconnectPrisma();
});
describe('Route cityId filter', () => {
  it('filters by exact cityId and keeps drafts hidden', async () => {
    const response = await fetch(`${url}?cityId=city_poznan`);
    assert.equal(response.status, 200);
    assert.deepEqual(find.mock.calls[0]?.arguments[0].where, {
      status: 'PUBLISHED',
      cityId: 'city_poznan',
    });
  });
  it('returns an empty successful collection for an unknown city', async () => {
    const response = await fetch(`${url}?cityId=unknown_city`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
    assert.deepEqual(find.mock.calls[0]?.arguments[0].where, {
      status: 'PUBLISHED',
      cityId: 'unknown_city',
    });
  });
  it('uses one complete query without pagination or a count query', async () => {
    const count = mock.fn(async () => {
      throw new Error('Count must not be queried');
    });
    prisma.route.count = count as unknown as typeof prisma.route.count;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [] });
    assert.equal(find.mock.calls.length, 1);
    assert.equal(count.mock.calls.length, 0);
    const options = find.mock.calls[0]?.arguments[0];
    assert.equal('skip' in options, false);
    assert.equal('take' in options, false);
    assert.deepEqual(options.orderBy, [{ name: 'asc' }, { id: 'asc' }]);
  });

  it('returns more than the former 60-route page size without truncation', async () => {
    const routes = Array.from({ length: 65 }, (_, i) => ({
      id: `route_${i}`,
      slug: `route-${i}`,
      name: `Route ${i}`,
      summary: '',
      category: 'NATURE',
      status: 'PUBLISHED',
      coverImageUrl: null,
      city: { id: 'city_poznan', slug: 'poznan', name: 'Poznań' },
      distanceMeters: 100,
      durationMinutes: 10,
      stopCount: 2,
      costPln: 0,
      publishedAt: null,
      stops: [],
    }));
    prisma.route.findMany = mock.fn(async () => routes) as unknown as typeof prisma.route.findMany;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['data']);
    assert.equal(body.data.length, 65);
    assert.equal(body.data[64].id, 'route_64');
  });

  for (const query of [
    'cityId=',
    'cityId=a&cityId=b',
    'cityId=city_poznan&city=poznan',
    'page=1',
    'limit=10',
    'unknown=1',
    'city=poznan',
    'q=park',
    'category=NATURE',
    'maxDurationMinutes=90',
    'minDurationMinutes=10',
    'minDistanceKm=1',
    'maxDistanceKm=5',
    'sort=newest',
  ]) {
    it(`rejects invalid or ambiguous input: ${query}`, async () => {
      const response = await fetch(`${url}?${query}`);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
      assert.equal(find.mock.calls.length, 0);
    });
  }
});
