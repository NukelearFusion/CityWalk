const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const build = mkdtempSync(path.join(tmpdir(), 'trasa-saved-routes-'));
after(() => rmSync(build, { recursive: true, force: true }));
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--target', 'ES2022',
  '--module', 'Node16', '--moduleResolution', 'node16', '--strict', '--skipLibCheck', '--types', 'node',
  '--rootDir', 'src', '--outDir', build, 'src/lib/saved-routes.ts', 'src/api/mock-data.ts',
], { cwd: root, stdio: 'inherit' });
const { createSavedRouteStore, parseSavedRoutes, routeIdentity, isViewableRoute } = require(path.join(build, 'lib/saved-routes.js'));
const { generatedRouteFixtures, routeFixture } = require(path.join(build, 'api/mock-data.js'));
const { createRouteGenerator, regenerationRequest } = require(path.join(build, 'lib/generator.js'));
const clone = (value) => JSON.parse(JSON.stringify(value));
const request = { cityId: 'city_poznan', categoryIds: ['sightseeing', 'food'], budgetPln: 150, maxMinutes: 180, walkingIntensity: 'medium' };
function memory() {
  let value = null;
  return { read: async () => clone(value), write: async (routes) => { value = clone(routes); } };
}

test('explicit save persists the complete route and successful request across store reloads', async () => {
  const storage = memory();
  const store = createSavedRouteStore(storage);
  assert.deepEqual(await store.list(), []);
  const { saved } = await store.save(generatedRouteFixtures[0], request);
  assert.deepEqual(saved.route, generatedRouteFixtures[0]);
  assert.deepEqual(saved.request, request);
  assert.ok(saved.id.startsWith('local_'));
  assert.ok(Number.isFinite(Date.parse(saved.savedAt)));
  const reloaded = createSavedRouteStore(storage);
  assert.deepEqual(await reloaded.list(), [saved]);
  assert.deepEqual((await reloaded.list())[0].route.geometry, generatedRouteFixtures[0].geometry);
});

test('concurrent duplicate saves create only one item, while distinct routes are retained', async () => {
  const store = createSavedRouteStore(memory());
  const results = await Promise.all(Array.from({ length: 10 }, () => store.save(generatedRouteFixtures[0], request)));
  assert.equal(new Set(results.map(({ saved }) => saved.id)).size, 1);
  assert.equal((await store.list()).length, 1);
  await Promise.all([store.save(generatedRouteFixtures[1], request), store.save(generatedRouteFixtures[2], request)]);
  assert.equal((await store.list()).length, 3);
  const reordered = Object.fromEntries(Object.entries(generatedRouteFixtures[0]).reverse());
  assert.equal(routeIdentity(reordered), routeIdentity(generatedRouteFixtures[0]));
  await store.save(reordered, request);
  assert.equal((await store.list()).length, 3);
});

test('saving takes an immutable snapshot before asynchronous writes', async () => {
  const store = createSavedRouteStore(memory());
  const route = clone(generatedRouteFixtures[0]);
  const preferences = clone(request);
  const pending = store.save(route, preferences);
  route.title = 'Changed current route';
  route.stops[0].place.name = 'Changed current place';
  preferences.budgetPln = 999;
  const { saved } = await pending;
  assert.deepEqual(saved.route, generatedRouteFixtures[0]);
  assert.deepEqual(saved.request, request);
});

test('regeneration creates a new current route without changing a saved version or its preferences', async () => {
  const store = createSavedRouteStore(memory());
  const { saved } = await store.save(generatedRouteFixtures[0], request);
  const before = clone(saved);
  const run = createRouteGenerator(async () => generatedRouteFixtures[1]);
  const next = await run(regenerationRequest(saved.request, saved.route.stops.map(({ place }) => place.id)));
  assert.notDeepEqual(next.route, saved.route);
  assert.deepEqual((await store.list())[0], before);
  await store.save(next.route, next.request);
  assert.equal((await store.list()).length, 2);
});

test('deleting one saved route leaves other saved versions intact and survives reload', async () => {
  const storage = memory();
  const store = createSavedRouteStore(storage);
  const first = await store.save(generatedRouteFixtures[0], request);
  const second = await store.save(generatedRouteFixtures[1], request);
  const remaining = await store.remove(first.saved.id);
  assert.deepEqual(remaining, [second.saved]);
  assert.deepEqual(await createSavedRouteStore(storage).list(), remaining);
  assert.deepEqual(await store.remove('missing'), remaining);
});

test('curated routes are saved losslessly without inventing generation preferences', async () => {
  const store = createSavedRouteStore(memory());
  const { saved } = await store.save(routeFixture.data);
  assert.deepEqual(saved.route, routeFixture.data);
  assert.equal(saved.request, null);
  assert.equal(saved.route.description, routeFixture.data.description);
});

test('storage failures propagate, preserve existing data, and do not lock later operations', async () => {
  const storage = memory();
  const first = await createSavedRouteStore(storage).save(generatedRouteFixtures[0], request);
  let fail = true;
  const store = createSavedRouteStore({ ...storage, write: async (routes) => {
    if (fail) throw new Error('Storage full');
    await storage.write(routes);
  } });
  await assert.rejects(store.save(generatedRouteFixtures[1], request), /Storage full/);
  await assert.rejects(store.remove(first.saved.id), /Storage full/);
  assert.deepEqual(await store.list(), [first.saved]);
  fail = false;
  await store.save(generatedRouteFixtures[1], request);
  assert.equal((await store.list()).length, 2);
});

test('corrupt data and read failures never get silently replaced with an empty collection', async () => {
  let writes = 0;
  for (const invalid of [{}, [{ id: 'broken' }], [{ id: 'a', savedAt: 'invalid date', route: generatedRouteFixtures[0], request }]]) {
    const store = createSavedRouteStore({ read: async () => invalid, write: async () => { writes++; } });
    await assert.rejects(store.list());
    await assert.rejects(store.save(generatedRouteFixtures[0], request));
    await assert.rejects(store.remove('a'));
  }
  const unreadable = createSavedRouteStore({ read: async () => { throw new Error('Read failed'); }, write: async () => { writes++; } });
  await assert.rejects(unreadable.save(generatedRouteFixtures[0], request), /Read failed/);
  assert.equal(writes, 0);
});

test('invalid routes and incompatible requests are rejected before writes', async () => {
  const store = createSavedRouteStore(memory());
  for (const patch of [{ geometry: null }, { stops: [] }, { statistics: {} }, { title: '' }]) {
    const invalid = { ...generatedRouteFixtures[0], ...patch };
    assert.equal(isViewableRoute(invalid), false);
    await assert.rejects(store.save(invalid, request));
  }
  await assert.rejects(store.save(generatedRouteFixtures[0], { ...request, cityId: 'different_city' }));
  await assert.rejects(store.save(generatedRouteFixtures[0], { ...request, budgetPln: -1 }));
  assert.deepEqual(parseSavedRoutes(null), []);
  assert.deepEqual(await store.list(), []);
});
