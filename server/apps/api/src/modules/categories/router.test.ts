import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import { categoriesResponseSchema } from '@citywalk/shared';

// No database calls are made by this suite. Never use production configuration.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/categories_no_database';
process.env.JWT_SECRET = 'categories-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'categories-test@example.com';
const { createApp } = await import('../../app.js');
const { disconnectPrisma } = await import('../../lib/prisma.js');

const expected = {
  data: [
    { id: 'sightseeing', name: 'Zwiedzanie' },
    { id: 'food', name: 'Jedzenie' },
    { id: 'entertainment', name: 'Rozrywka' },
    { id: 'nature', name: 'Przyroda' },
  ],
};

let server: Server;
let baseUrl: string;
before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1/categories`;
});
after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  await disconnectPrisma();
});

describe('GET /api/v1/categories — revised MVP contract', () => {
  it('is anonymous, returns the four Polish categories in stable order', async () => {
    const response = await fetch(baseUrl);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    const body = await response.json();
    assert.deepEqual(body, expected);
    assert.equal(categoriesResponseSchema.safeParse(body).success, true);
  });

  it('does not localize reference data using Accept-Language', async () => {
    const response = await fetch(baseUrl, { headers: { 'Accept-Language': 'en' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  });

  for (const query of ['?page=1', '?limit=10', '?language=en', '?unknown=']) {
    it(`rejects unknown query fields ${query}`, async () => {
      const response = await fetch(baseUrl + query);
      assert.equal(response.status, 400);
      const body = await response.json();
      assert.equal(body.error.code, 'VALIDATION_ERROR');
      assert.ok(body.error.issues.some((issue: { path: string }) => issue.path === '$'));
    });
  }

  // fetch forbids GET bodies; node:http permits testing invalid callers.
  for (const [contentType, payload] of [
    ['application/json', '{}'],
    ['application/json', 'null'],
    ['text/plain', 'unexpected'],
  ]) {
    it(`rejects a nonempty ${contentType} body: ${payload}`, async () => {
      const { request } = await import('node:http');
      const response = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = request(
          baseUrl,
          {
            method: 'GET',
            headers: {
              'Content-Type': contentType!,
              'Content-Length': Buffer.byteLength(payload!),
            },
          },
          (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              body += chunk;
            });
            res.on('end', () => resolve({ status: res.statusCode!, body }));
            res.on('error', reject);
          },
        );
        req.on('error', reject);
        req.end(payload);
      });
      assert.equal(response.status, 400);
      assert.equal(JSON.parse(response.body).error.code, 'VALIDATION_ERROR');
    });
  }
});
