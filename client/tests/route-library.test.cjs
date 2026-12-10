const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const build = mkdtempSync(path.join(tmpdir(), 'trasa-route-library-'));
after(() => rmSync(build, { recursive: true, force: true }));
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--target', 'ES2022',
  '--module', 'Node16', '--moduleResolution', 'node16', '--strict', '--skipLibCheck', '--types', 'node',
  '--rootDir', 'src', '--outDir', build, 'src/lib/route-library.ts', 'src/lib/route-session.ts', 'src/api/transport.ts',
], { cwd: root, stdio: 'inherit' });
const { createRouteLibraryStore, createRouteEntry, routeEntries, parseRouteLibrary, routeLibraryKey, LEGACY_BOOKMARKS_KEY } = require(path.join(build, 'lib/route-library.js'));
const { routeIdentity, isViewableRoute } = require(path.join(build, 'lib/route-snapshot.js'));
const { createRouteSession, scopedStorageKey } = require(path.join(build, 'lib/route-session.js'));
const { generatedRouteFixtures: generated, routeFixture } = require(path.join(build, 'api/mock-data.js'));
const clone = (value) => JSON.parse(JSON.stringify(value));
const request = { cityId: 'city_poznan', categoryIds: ['sightseeing', 'food'], budgetPln: 150, maxMinutes: 180, walkingIntensity: 'medium' };
function memory(initial = []) {
  const values = new Map(initial.map(([key, value]) => [key, clone(value)]));
  return { values, read: async (key) => clone(values.get(key) ?? null), write: async (key, value) => { values.set(key, clone(value)); } };
}
const entry = (route = generated[0], addedAt) => ({ ...createRouteEntry(route, request), ...(addedAt ? { addedAt } : {}) });

test('each generation event has its own history reference, sharing identical route snapshots', async () => {
  const store = createRouteLibraryStore(memory());
  const first = entry(), second = entry();
  await store.addHistory('guest', first);
  const library = await store.addHistory('guest', second);
  assert.equal(library.history.length, 2);
  assert.equal(library.routes.length, 1);
  assert.equal(library.bookmarks.length, 0);
  assert.equal(library.history[0].routeId, library.history[1].routeId);
  assert.deepEqual(routeEntries(library, 'history')[0].route, generated[0]);
  assert.deepEqual(routeEntries(library, 'history')[0].request, request);
  await store.addHistory('guest', second); // Retry the same event, not another generation.
  assert.equal((await store.list('guest')).history.length, 2);
});

test('history is newest first, persists after restart and regeneration preserves saved versions', async () => {
  const storage = memory(), store = createRouteLibraryStore(storage);
  await store.addHistory('guest', entry(generated[0], '2026-12-09T10:00:00Z'));
  await store.bookmark('guest', generated[0], request);
  const savedBefore = routeEntries(await store.list('guest'), 'bookmarks');
  await store.addHistory('guest', entry(generated[1], '2026-12-09T12:00:00Z'));
  // Insertion order cannot override the actual generation date.
  await store.addHistory('guest', entry(generated[2], '2026-12-09T11:00:00Z'));
  const reloaded = await createRouteLibraryStore(storage).list('guest');
  assert.deepEqual(routeEntries(reloaded, 'history').map(({ route }) => route.title), [generated[1].title, generated[2].title, generated[0].title]);
  assert.deepEqual(routeEntries(reloaded, 'bookmarks'), savedBefore);
  assert.equal(reloaded.routes.length, 3);
});

test('removing either reference leaves the other collection and route data intact', async () => {
  const storage = memory(), store = createRouteLibraryStore(storage);
  const original = entry();
  await store.addHistory('guest', original);
  let library = await store.bookmark('guest', original.route, original.request);
  assert.equal(library.routes.length, 1);
  library = await store.remove('guest', 'bookmarks', library.bookmarks[0].id);
  assert.deepEqual(routeEntries(library, 'history'), [original]);
  assert.equal(library.bookmarks.length, 0);
  library = await store.bookmark('guest', original.route, original.request);
  const bookmarkBefore = routeEntries(library, 'bookmarks');
  library = await store.remove('guest', 'history', original.id);
  assert.deepEqual(routeEntries(library, 'bookmarks'), bookmarkBefore);
  assert.equal(library.history.length, 0);
  assert.equal(library.routes.length, 1);
  const reloaded = await createRouteLibraryStore(storage).list('guest');
  assert.deepEqual(reloaded, library);
  library = await store.remove('guest', 'bookmarks', library.bookmarks[0].id);
  assert.equal(library.routes.length, 0); // Only unreferenced local data is collected.
});

test('concurrent bookmark saves deduplicate, including reordered keys, and capture immutable data', async () => {
  const store = createRouteLibraryStore(memory());
  const route = clone(generated[0]), preferences = clone(request);
  const saving = store.bookmark('guest', route, preferences);
  route.title = 'Changed current route'; route.stops[0].place.name = 'Changed place'; preferences.budgetPln = 999;
  await saving;
  await Promise.all(Array.from({ length: 10 }, () => store.bookmark('guest', generated[0], request)));
  const reordered = Object.fromEntries(Object.entries(generated[0]).reverse());
  assert.equal(routeIdentity(reordered), routeIdentity(generated[0]));
  const library = await store.bookmark('guest', reordered, request);
  assert.equal(library.bookmarks.length, 1);
  assert.deepEqual(routeEntries(library, 'bookmarks')[0].route, generated[0]);
  assert.deepEqual(routeEntries(library, 'bookmarks')[0].request, request);
});

test('curated/popular/Explore routes can be bookmarked losslessly without entering history', async () => {
  const store = createRouteLibraryStore(memory());
  const library = await store.bookmark('guest', routeFixture.data);
  assert.equal(library.history.length, 0);
  const [saved] = routeEntries(library, 'bookmarks');
  assert.deepEqual(saved.route, routeFixture.data);
  assert.equal(saved.request, null);
  assert.equal(saved.route.description, routeFixture.data.description);
});

test('migration preserves existing guest bookmarks and dates once, without inventing history or deleting the source', async () => {
  const legacy = [{ id: 'existing', savedAt: '2026-12-07T10:00:00Z', route: generated[0], request },
    { id: 'curated', savedAt: '2026-12-08T10:00:00Z', route: routeFixture.data, request: null }];
  const storage = memory([[LEGACY_BOOKMARKS_KEY, legacy]]), store = createRouteLibraryStore(storage);
  let library = await store.list('guest');
  assert.equal(library.history.length, 0);
  assert.equal(library.bookmarks.length, 2);
  assert.equal(library.bookmarks.find(({ id }) => id === 'existing').addedAt, legacy[0].savedAt);
  assert.deepEqual(routeEntries(library, 'bookmarks').find(({ id }) => id === 'existing').route, generated[0]);
  assert.deepEqual(storage.values.get(LEGACY_BOOKMARKS_KEY), legacy);
  await store.remove('guest', 'bookmarks', 'existing');
  library = await createRouteLibraryStore(storage).list('guest');
  assert.equal(library.bookmarks.length, 1); // No re-import after deletion or restart.
  assert.deepEqual(storage.values.get(LEGACY_BOOKMARKS_KEY), legacy);
  assert.equal((await store.list('account:a')).bookmarks.length, 0); // Guest data is not claimed by an account.
});

test('guest and account libraries and active-viewer keys are isolated across switches and restarts', async () => {
  const storage = memory(), store = createRouteLibraryStore(storage);
  await store.addHistory('guest', entry(generated[0]));
  await store.bookmark('guest', generated[0], request);
  await store.addHistory('account:a', entry(generated[1]));
  await store.bookmark('account:b', routeFixture.data);
  assert.equal((await store.list('account:a')).bookmarks.length, 0);
  assert.equal((await store.list('account:b')).history.length, 0);
  await store.remove('account:a', 'history', (await store.list('account:a')).history[0].id);
  assert.equal((await store.list('guest')).history.length, 1);
  const restarted = createRouteLibraryStore(storage);
  assert.equal((await restarted.list('guest')).bookmarks.length, 1);
  assert.equal((await restarted.list('account:a')).routes.length, 0);
  assert.deepEqual(routeEntries(await restarted.list('account:b'), 'bookmarks')[0].route, routeFixture.data);
  assert.equal(scopedStorageKey('current', 'guest'), 'current');
  assert.notEqual(scopedStorageKey('current', 'account:a'), scopedStorageKey('current', 'guest'));
  assert.notEqual(routeLibraryKey('account:a'), routeLibraryKey('account:b'));
});

test('failed writes preserve both collections; retrying the same generation does not duplicate it', async () => {
  const storage = memory(), store = createRouteLibraryStore(storage), original = entry();
  await store.addHistory('guest', original); await store.bookmark('guest', original.route, original.request);
  const before = await store.list('guest');
  let fail = true;
  const failing = createRouteLibraryStore({ ...storage, write: async (key, value) => {
    if (fail) throw new Error('Storage full');
    await storage.write(key, value);
  } });
  const next = entry(generated[1]);
  await assert.rejects(failing.addHistory('guest', next), /Storage full/);
  await assert.rejects(failing.remove('guest', 'history', original.id), /Storage full/);
  await assert.rejects(failing.bookmark('guest', generated[2], request), /Storage full/);
  assert.deepEqual(await failing.list('guest'), before);
  fail = false;
  await failing.addHistory('guest', next); await failing.addHistory('guest', next);
  assert.equal((await failing.list('guest')).history.length, 2);
});

test('corrupt current/legacy data and read failures never get silently overwritten', async () => {
  let writes = 0;
  for (const [key, value] of [[LEGACY_BOOKMARKS_KEY, [{ id: 'broken' }]], [routeLibraryKey('guest'), { version: 2 }]]) {
    const storage = memory([[key, value]]);
    const store = createRouteLibraryStore({ ...storage, write: async () => { writes++; } });
    await assert.rejects(store.list('guest'));
    await assert.rejects(store.addHistory('guest', entry()));
    await assert.rejects(store.bookmark('guest', generated[0], request));
    await assert.rejects(store.remove('guest', 'bookmarks', 'a'));
  }
  const unreadable = createRouteLibraryStore({ read: async () => { throw new Error('Read failed'); }, write: async () => { writes++; } });
  await assert.rejects(unreadable.list('guest'), /Read failed/);
  assert.equal(writes, 0);
});

test('invalid snapshots, references and generation preferences are rejected', async () => {
  const store = createRouteLibraryStore(memory());
  for (const patch of [{ geometry: null }, { stops: [] }, { statistics: {} }, { title: '' }]) {
    const route = { ...generated[0], ...patch };
    assert.equal(isViewableRoute(route), false);
    assert.throws(() => store.bookmark('guest', route, request));
  }
  assert.throws(() => createRouteEntry(generated[0], { ...request, cityId: 'other_city' }));
  assert.throws(() => createRouteEntry(generated[0], { ...request, budgetPln: -1 }));
  await assert.rejects(store.addHistory('guest', createRouteEntry(generated[0])));
  const library = await store.addHistory('guest', entry());
  library.history[0].routeId = 'missing';
  assert.throws(() => parseRouteLibrary(library));
});

test('identity verification hides all data during sign-in, failures and account changes; stale responses cannot leak', async () => {
  const pending = new Map();
  const session = createRouteSession((token) => new Promise((resolve, reject) => pending.set(token, { resolve, reject })));
  assert.equal(session.getSnapshot().scope, 'guest');
  const first = session.setToken('token-a');
  assert.deepEqual(session.getSnapshot(), { scope: null, status: 'pending', revision: 1 });
  const second = session.setToken('token-b');
  pending.get('token-b').resolve({ id: 'b' }); await second;
  assert.equal(session.getSnapshot().scope, 'account:b');
  pending.get('token-a').resolve({ id: 'a' }); await first;
  assert.equal(session.getSnapshot().scope, 'account:b');
  const failed = session.setToken('expired');
  assert.equal(session.getSnapshot().scope, null);
  pending.get('expired').reject(new Error('Unauthorized')); await failed;
  assert.equal(session.getSnapshot().scope, null);
  assert.equal(session.getSnapshot().status, 'error');
  await session.setToken(null);
  assert.equal(session.getSnapshot().scope, 'guest');
  const late = session.setToken('late'); await session.setToken(null);
  pending.get('late').resolve({ id: 'a' }); await late;
  assert.equal(session.getSnapshot().scope, 'guest');
});

test('transport token lifecycle verifies /user/me before selecting the account local fallback', async () => {
  process.env.EXPO_PUBLIC_API_MOCK = 'false';
  process.env.EXPO_PUBLIC_API_URL = 'https://api.example.test/api/v1';
  const transport = require(path.join(build, 'api/transport.js'));
  const originalFetch = global.fetch;
  let called;
  global.fetch = async (url, options) => {
    called = { url, options };
    return new Response(JSON.stringify({ data: { id: 'verified_user', email: 'user@example.test', emailVerified: true, role: 'user' } }));
  };
  try {
    transport.setAccessToken('opaque-access-token');
    assert.equal(transport.getRouteSession().scope, null);
    await new Promise((resolve) => {
      const stop = transport.subscribeRouteSession(() => {
        if (transport.getRouteSession().status !== 'pending') { stop(); resolve(); }
      });
    });
    assert.equal(called.url, 'https://api.example.test/api/v1/user/me');
    assert.equal(called.options.headers.Authorization, 'Bearer opaque-access-token');
    assert.equal(transport.getRouteSession().scope, 'account:verified_user');
    transport.setAccessToken(null);
    assert.equal(transport.getRouteSession().scope, 'guest');
  } finally { global.fetch = originalFetch; }
});
