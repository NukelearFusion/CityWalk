import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import express from 'express';

// No database or Gemini calls are made by this suite. Never use production configuration.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/ai_no_database';
process.env.JWT_SECRET = 'ai-test-only-secret-at-least-32-characters-long';
process.env.RECOVERY_EMAIL = 'ai-test@example.com';
const { createAiRouter } = await import('./router.js');
const { errorHandler } = await import('../../middleware/error-handler.js');
const { disconnectPrisma } = await import('../../lib/prisma.js');

const fakeModel = {
  generateJson: async () => '{"reply":"Hej","stops":[],"suggestions":[]}',
};

async function listen(router: express.Router): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use('/ai', router);
  app.use(errorHandler);

  const server = await new Promise<Server>((resolve, reject) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
    started.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return { server, baseUrl: `http://127.0.0.1:${address.port}/ai` };
}

const close = (server: Server) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

const chat = (baseUrl: string, body: unknown) =>
  fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('Tryb AI without a Gemini key', () => {
  let server: Server;
  let baseUrl: string;
  before(async () => ({ server, baseUrl } = await listen(createAiRouter(null))));
  after(() => close(server));

  it('reports itself unavailable', async () => {
    const response = await fetch(`${baseUrl}/status`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { available: false });
  });

  it('answers 503 AI_UNAVAILABLE to a chat, even a malformed one', async () => {
    const response = await chat(baseUrl, {});
    assert.equal(response.status, 503);
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'AI_UNAVAILABLE');
  });
});

describe('Tryb AI with a model', () => {
  let server: Server;
  let baseUrl: string;
  before(async () => ({ server, baseUrl } = await listen(createAiRouter(fakeModel))));
  after(async () => {
    await close(server);
    await disconnectPrisma();
  });

  it('reports itself available', async () => {
    const response = await fetch(`${baseUrl}/status`);
    assert.deepEqual(await response.json(), { available: true });
  });

  it('rejects a conversation that does not end with the user', async () => {
    const response = await chat(baseUrl, {
      city: 'poznan',
      messages: [
        { role: 'user', text: 'Cześć' },
        { role: 'assistant', text: 'Dzień dobry' },
      ],
    });
    assert.equal(response.status, 400);
  });

  it('rejects an empty or overlong message', async () => {
    for (const text of ['   ', 'x'.repeat(1001)]) {
      const response = await chat(baseUrl, { city: 'poznan', messages: [{ role: 'user', text }] });
      assert.equal(response.status, 400);
    }
  });
});
