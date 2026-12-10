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
const { prisma, disconnectPrisma } = await import('../../lib/prisma.js');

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

const route = (baseUrl: string, body: unknown) =>
  fetch(`${baseUrl}/route`, {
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

  it('answers 503 AI_UNAVAILABLE to a route request too', async () => {
    const response = await route(baseUrl, { message: 'Zabytki', history: [], city: 'poznan' });
    assert.equal(response.status, 503);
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

describe('Tryb AI route from the AI page', () => {
  const city = {
    id: 'city_poznan',
    slug: 'poznan',
    name: 'Poznań',
    centerLatitude: 52.4084,
    centerLongitude: 16.9342,
  };
  const stop = (id: string, name: string, category: string, costPln: number, offset: number) => ({
    id,
    routeId: 'route_1',
    position: offset,
    name,
    description: '',
    latitude: city.centerLatitude + offset * 0.001,
    longitude: city.centerLongitude + offset * 0.001,
    imageUrl: null,
    category,
    costPln,
    visitMinutes: 30,
    address: '',
  });
  // Alphabetical references: Fara P1, Ratusz P2, Rogalowe Muzeum P3, Zamek P4.
  const stops = [
    stop('s1', 'Ratusz', 'SIGHTSEEING', 25, 1),
    stop('s2', 'Fara', 'SIGHTSEEING', 0, 2),
    stop('s3', 'Zamek', 'SIGHTSEEING', 25, 3),
    stop('s4', 'Rogalowe Muzeum', 'FOOD', 40, 4),
  ];

  const originals = { city: prisma.city.findFirst, stops: prisma.routeStop.findMany };
  let cityLookup: unknown;
  let seen: { system: string; turns: { role: string; text: string }[] } | undefined;
  let nextAnswer: object = {};
  const model = {
    generateJson: async (request: { system: string; turns: { role: string; text: string }[] }) => {
      seen = request;
      return JSON.stringify(nextAnswer);
    },
  };

  let server: Server;
  let baseUrl: string;
  before(async () => {
    prisma.city.findFirst = (async (args: unknown) => {
      cityLookup = args;
      return city;
    }) as unknown as typeof originals.city;
    prisma.routeStop.findMany = (async () => stops) as unknown as typeof originals.stops;
    ({ server, baseUrl } = await listen(createAiRouter(model)));
  });
  after(async () => {
    prisma.city.findFirst = originals.city;
    prisma.routeStop.findMany = originals.stops;
    await close(server);
  });

  it('answers with a route in the generated-route shape', async () => {
    nextAnswer = {
      reply: 'Spacer po Starym Rynku.',
      title: 'Stary Rynek na szybko',
      stops: ['P2', 'P4', 'P1'],
      suggestions: ['Taniej'],
      budgetPln: 999,
    };

    const response = await route(baseUrl, {
      message: 'Zabytki Starego Miasta',
      history: [],
      city: 'city_poznan',
      preferences: { budgetPln: 30 },
    });

    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      type: string;
      text: string;
      chips: string[];
      route: {
        title: string;
        city: { id: string };
        statistics: { estimatedCostPln: number };
        stops: { place: { name: string } }[];
        geometry: { type: string };
      };
    };
    assert.equal(body.type, 'route');
    assert.equal(body.text, 'Spacer po Starym Rynku.');
    assert.deepEqual(body.chips, ['Taniej']);
    assert.equal(body.route.title, 'Stary Rynek na szybko');
    assert.equal(body.route.city.id, 'city_poznan');
    assert.equal(body.route.geometry.type, 'LineString');
    // The form said 30 zł, whatever the model claims: Ratusz and Zamek cannot both fit.
    assert.ok(body.route.statistics.estimatedCostPln <= 30);
    assert.equal(body.route.stops.length, 2);
  });

  it('finds the city by id or by slug', async () => {
    nextAnswer = { reply: 'Hej', stops: [], suggestions: [] };
    await route(baseUrl, { message: 'Hej', history: [], city: 'poznan' });

    assert.deepEqual(cityLookup, {
      where: { OR: [{ id: 'poznan' }, { slug: 'poznan' }] },
      select: { id: true, slug: true, name: true, centerLatitude: true, centerLongitude: true },
    });
  });

  it('asks back when the model wants to know more', async () => {
    nextAnswer = {
      reply: 'Ile masz czasu?',
      stops: [],
      suggestions: ['2 godziny', 'Pół dnia'],
    };

    const response = await route(baseUrl, { message: 'Coś fajnego', history: [], city: 'poznan' });

    assert.deepEqual(await response.json(), {
      type: 'question',
      text: 'Ile masz czasu?',
      chips: ['2 godziny', 'Pół dnia'],
    });
  });

  it('passes the earlier conversation to the model before the new message', async () => {
    nextAnswer = { reply: 'Dobrze', stops: [], suggestions: [] };
    await route(baseUrl, {
      message: '2 godziny, 50 zł',
      history: [
        { role: 'user', text: 'Coś fajnego' },
        { role: 'assistant', text: 'Ile masz czasu?' },
      ],
      city: 'poznan',
    });

    assert.deepEqual(
      seen?.turns.map((turn) => turn.role),
      ['user', 'model', 'user'],
    );
    assert.match(seen!.turns[2]!.text, /^2 godziny, 50 zł/);
  });

  it('offers the model only places of the chosen categories', async () => {
    nextAnswer = { reply: 'Hej', stops: [], suggestions: [] };
    await route(baseUrl, {
      message: 'Głodny jestem',
      history: [],
      city: 'poznan',
      preferences: { categoryIds: ['food'] },
    });

    assert.match(seen!.system, /Rogalowe Muzeum/);
    assert.doesNotMatch(seen!.system, /Ratusz/);
  });

  it('rejects an empty message, an unknown category and a missing city', async () => {
    const bodies = [
      { message: '  ', history: [], city: 'poznan' },
      { message: 'Hej', history: [], city: 'poznan', preferences: { categoryIds: ['shopping'] } },
      { message: 'Hej', history: [], city: '' },
    ];
    for (const body of bodies) {
      assert.equal((await route(baseUrl, body)).status, 400);
    }
  });

  it('starts the walk next to the traveller when the app knows where they are', async () => {
    nextAnswer = { reply: 'Proszę', stops: ['P1', 'P2', 'P4'], suggestions: [] };
    const zamek = stops[2]!;
    const response = await route(baseUrl, {
      message: 'Zabytki',
      history: [],
      city: 'poznan',
      start: { latitude: zamek.latitude, longitude: zamek.longitude },
    });

    const body = (await response.json()) as { route: { stops: { place: { name: string } }[] } };
    assert.equal(body.route.stops[0]!.place.name, 'Zamek');
  });
});
