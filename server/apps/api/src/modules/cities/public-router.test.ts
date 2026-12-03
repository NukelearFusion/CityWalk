import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import type { Server } from 'node:http';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/cities_no_database';
process.env.JWT_SECRET = 'cities-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'cities-test@example.com';
const { createApp } = await import('../../app.js');
const { prisma, disconnectPrisma } = await import('../../lib/prisma.js');
const city = {
  id: 'city_poznan',
  slug: 'poznan',
  name: 'Poznań',
  country: 'Polska',
  description: 'Spacery po mieście',
  coverImageUrl: null,
  centerLatitude: 52.4083,
  centerLongitude: 16.9342,
  defaultZoom: 13,
  createdAt: new Date(),
  updatedAt: new Date(),
  _count: { routes: 2 },
};
const originalFindMany = prisma.city.findMany;
const originalFindUnique = prisma.city.findUnique;
function restoreRepository() {
  prisma.city.findMany = originalFindMany;
  prisma.city.findUnique = originalFindUnique;
}
let server: Server;
let baseUrl: string;
before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1/cities`;
});
beforeEach(restoreRepository);
after(async () => {
  restoreRepository();
  if (server)
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  await disconnectPrisma();
});

describe('City list envelope migration', () => {
  it('returns data while preserving the fields used by current screens', async () => {
    const findMany = mock.fn(async () => [city]);
    prisma.city.findMany = findMany as unknown as typeof prisma.city.findMany;
    const response = await fetch(baseUrl);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      data: [
        {
          id: city.id,
          slug: city.slug,
          name: city.name,
          country: city.country,
          description: city.description,
          coverImageUrl: null,
          centerLatitude: city.centerLatitude,
          centerLongitude: city.centerLongitude,
          defaultZoom: 13,
          routeCount: 2,
        },
      ],
    });
    assert.deepEqual(findMany.mock.calls[0]?.arguments[0], {
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { routes: { where: { status: 'PUBLISHED' } } } } },
    });
  });

  it('returns data: [] when there are no cities', async () => {
    prisma.city.findMany = mock.fn(async () => []) as unknown as typeof prisma.city.findMany;
    const response = await fetch(baseUrl);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [] });
  });

  it('keeps the legacy city-details endpoint usable during migration', async () => {
    prisma.city.findUnique = mock.fn(async () => city) as unknown as typeof prisma.city.findUnique;
    const response = await fetch(`${baseUrl}/poznan`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.city.slug, 'poznan');
    assert.equal(body.city.routeCount, 2);
  });

  it('returns an error rather than a successful empty list when the database fails', async () => {
    prisma.city.findMany = mock.fn(async () => {
      throw new Error('Test database failure');
    }) as unknown as typeof prisma.city.findMany;
    const response = await fetch(baseUrl);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error.code, 'INTERNAL_ERROR');
  });
});
