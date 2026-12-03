import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import type { Server } from 'node:http';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/details_no_database';
process.env.JWT_SECRET = 'details-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'details-test@example.com';
const { createApp } = await import('../../app.js');
const { prisma, disconnectPrisma } = await import('../../lib/prisma.js');
const original = prisma.route.findFirst;
const route = {
  id: 'route_poznan',
  slug: 'stare-miasto',
  name: 'Stare Miasto',
  summary: 'Spacer',
  description: 'Opis',
  category: 'HISTORICAL',
  status: 'PUBLISHED',
  coverImageUrl: null,
  city: { id: 'city_poznan', slug: 'poznan', name: 'Poznań' },
  distanceMeters: 100,
  durationMinutes: 30,
  stopCount: 0,
  costPln: 0,
  publishedAt: null,
  stops: [],
  images: [],
};
let server: Server;
let base: string;
before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}/api/v1/routes/`;
});
beforeEach(() => {
  prisma.route.findFirst = original;
});
after(async () => {
  prisma.route.findFirst = original;
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  await disconnectPrisma();
});
describe('Route details by ID with legacy bookmarks', () => {
  it('prefers ID and returns a data envelope with ordered-stop query', async () => {
    const find = mock.fn(async () => route);
    prisma.route.findFirst = find as unknown as typeof original;
    const response = await fetch(base + route.id);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['data']);
    assert.equal(body.data.id, route.id);
    assert.deepEqual(body.data.stops, []);
    assert.equal(body.data.startingPoint, null);
    assert.equal(find.mock.calls.length, 1);
    const args = find.mock.calls[0]?.arguments[0];
    assert.deepEqual(args.where, { id: route.id });
    assert.deepEqual(args.include.stops, { orderBy: { position: 'asc' } });
    assert.deepEqual(args.include.images, { orderBy: { position: 'asc' } });
  });
  it('falls back to a published slug only when the ID is absent', async () => {
    let calls = 0;
    const find = mock.fn(async () => (++calls === 1 ? null : route));
    prisma.route.findFirst = find as unknown as typeof original;
    const response = await fetch(base + route.slug);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.id, route.id);
    assert.deepEqual(find.mock.calls[1]?.arguments[0].where, {
      slug: route.slug,
      status: 'PUBLISHED',
    });
  });
  it('does not fall through a draft ID to a colliding published slug', async () => {
    const find = mock.fn(async () => ({ ...route, status: 'DRAFT' }));
    prisma.route.findFirst = find as unknown as typeof original;
    const response = await fetch(base + route.id);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, 'NOT_FOUND');
    assert.equal(find.mock.calls.length, 1);
  });
  it('returns 404 when neither the ID nor a published slug exists', async () => {
    prisma.route.findFirst = mock.fn(async () => null) as unknown as typeof original;
    const response = await fetch(base + 'missing');
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, 'NOT_FOUND');
  });
  it('returns 500 when the database fails instead of reporting a missing route', async () => {
    prisma.route.findFirst = mock.fn(async () => {
      throw new Error('DB failure');
    }) as unknown as typeof original;
    const response = await fetch(base + route.id);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error.code, 'INTERNAL_ERROR');
  });
});
