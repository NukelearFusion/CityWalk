const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

// Compile the real API modules with the existing TypeScript dependency.
// Node's test runner needs no React Native runtime or additional test packages.
const build = mkdtempSync(path.join(tmpdir(), 'trasa-api-test-'));
after(() => rmSync(build, { recursive: true, force: true }));
execFileSync(process.execPath, [
  require.resolve('typescript/bin/tsc'), '--ignoreConfig', '--target', 'ES2022',
  '--module', 'Node16', '--moduleResolution', 'node16', '--strict', '--skipLibCheck',
  '--types', 'node', '--rootDir', 'src', '--outDir', build,
  'src/api/client.ts', 'src/api/presentation.ts', 'src/api/legacy.ts', 'src/lib/browse.ts',
], { cwd: path.resolve(__dirname, '..'), stdio: 'inherit' });

process.env.EXPO_PUBLIC_API_MOCK = 'true';
const { createApiClient, ApiError } = require(path.join(build, 'api/transport.js'));
const { displayPlan } = require(path.join(build, 'api/presentation.js'));
const api = require(path.join(build, 'api/client.js'));
const { routeHref, placeHref, filterCuratedRoutes, itineraryFromRoute } = require(path.join(build, 'lib/browse.js'));
const { routeFixture } = require(path.join(build, 'api/mock-data.js'));
const legacy = require(path.join(build, 'api/legacy.js'));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mock = createApiClient({ baseUrl: '', mock: true, fetch: () => assert.fail('Mock mode must not fetch') });
const preferences = {
  cityId: 'city_poznan', categoryIds: ['sightseeing'], budgetPln: 0,
  maxMinutes: 64, walkingIntensity: 'low',
};

test('all six public operations return complete, consistent Poznań data', async () => {
  const { data: cities } = await mock('get', '/cities', {});
  assert.equal(cities[0].name, 'Poznań');
  const { data: categories } = await mock('get', '/categories', {});
  assert.deepEqual(categories.map(({ id }) => id), ['sightseeing', 'food', 'entertainment', 'nature']);
  const { data: summaries } = await mock('get', '/routes', { parameters: { query: { cityId: cities[0].id } } });
  assert.equal(summaries.length, 1);
  assert.equal('stops' in summaries[0], false);
  const { data: route } = await mock('get', '/routes/{routeId}', { parameters: { path: { routeId: summaries[0].id } } });
  assert.equal(route.stops.length, route.statistics.stopCount);
  assert.equal(new Set(route.stops.map(({ place }) => place.id)).size, route.stops.length);
  assert.deepEqual(route.stops.map(({ position }) => position), [1, 2]);
  for (const { place } of route.stops) {
    const result = await mock('get', '/places/{placeId}', { parameters: { path: { placeId: place.id } } });
    assert.deepEqual(result.data, place);
    assert.equal(place.cityId, cities[0].id);
  }
  assert.equal(route.statistics.visitDurationMinutes, route.stops.reduce((sum, { place }) => sum + place.visitDurationMinutes, 0));
  assert.equal(route.statistics.estimatedCostPln, route.stops.reduce((sum, { place }) => sum + place.estimatedCostPln, 0));
  assert.equal(route.statistics.totalDurationMinutes, route.statistics.walkingDurationMinutes + route.statistics.visitDurationMinutes);
  assert.equal(route.geometry.type, 'LineString');
  assert.ok(route.geometry.coordinates.length > route.stops.length);
  for (const point of route.geometry.coordinates) {
    assert.equal(point.length, 2);
    assert.ok(Number.isFinite(point[0]) && Math.abs(point[0]) <= 180);
    assert.ok(Number.isFinite(point[1]) && Math.abs(point[1]) <= 90);
  }
  assert.deepEqual(route.geometry.coordinates[0], [route.stops[0].place.longitude, route.stops[0].place.latitude]);
  const { data: generated } = await mock('post', '/route-generator', { body: preferences });
  assert.equal('id' in generated, false);
  assert.deepEqual(generated.stops, route.stops);
  assert.deepEqual(generated.geometry, route.geometry);
  assert.deepEqual(generated.statistics, route.statistics);
});

test('mock collections filter by city; missing path resources use structured 404 errors', async () => {
  assert.deepEqual(await mock('get', '/routes', { parameters: { query: { cityId: 'unknown' } } }), { data: [] });
  for (const [resource, parameters] of [
    ['/routes/{routeId}', { routeId: 'unknown' }],
    ['/places/{placeId}', { placeId: 'unknown' }],
  ]) {
    await assert.rejects(mock('get', resource, { parameters: { path: parameters } }), (error) =>
      error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND' && error.name === 'NotFoundError');
  }
  const first = await mock('get', '/cities', {});
  first.data[0].name = 'Changed';
  assert.equal((await mock('get', '/cities', {})).data[0].name, 'Poznań');
});

test('generation respects time, category, exclusions and unsupported cities', async () => {
  for (const patch of [
    { maxMinutes: 30 }, { maxMinutes: 63 }, { categoryIds: ['food'] },
    { excludePlaceIds: ['place_fara'] }, { excludePlaceIds: ['place_stary_rynek'] },
  ]) {
    await assert.rejects(mock('post', '/route-generator', { body: { ...preferences, ...patch } }), (error) =>
      error instanceof ApiError && error.status === 422 && error.code === 'NO_FEASIBLE_ROUTE');
  }
  await assert.rejects(mock('post', '/route-generator', { body: { ...preferences, cityId: 'unknown' } }), { status: 422, code: 'CITY_NOT_SUPPORTED' });
  const result = await mock('post', '/route-generator', { body: {
    ...preferences, categoryIds: ['food', 'sightseeing'], excludePlaceIds: ['unknown'],
  } });
  assert.ok(result.data.statistics.totalDurationMinutes <= preferences.maxMinutes);
  assert.ok(result.data.statistics.distanceMeters <= 3000);
  assert.ok(result.data.statistics.estimatedCostPln <= preferences.budgetPln);
});

test('real transport serializes JSON, uses the configured base URL and supports bearer tokens', async () => {
  const calls = [];
  let token = 'first-token';
  const request = createApiClient({
    baseUrl: 'https://example.test/api/v1/', getAccessToken: () => token,
    fetch: async (...args) => { calls.push(args); return json({ data: {} }); },
  });
  await request('post', '/route-generator', { body: preferences });
  assert.equal(calls[0][0], 'https://example.test/api/v1/route-generator');
  assert.equal(calls[0][1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[0][1].body), preferences);
  assert.equal(calls[0][1].headers['Content-Type'], 'application/json');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer first-token');
  assert.equal(calls[0][1].credentials, undefined);
  token = null;
  await request('get', '/routes', { parameters: { query: { cityId: 'city_poznan' } } });
  assert.equal(calls[1][0], 'https://example.test/api/v1/routes?cityId=city_poznan');
  assert.equal(calls[1][1].body, undefined);
  assert.equal(calls[1][1].headers.Authorization, undefined);
  await request('get', '/user/me', { accessToken: 'override' });
  assert.equal(calls[2][1].headers.Authorization, 'Bearer override');
  await request('get', '/places/{placeId}', { parameters: { path: { placeId: 'a/b' } } });
  assert.equal(calls[3][0], 'https://example.test/api/v1/places/a%2Fb');
});

test('transport normalizes API errors, malformed responses, network failures and empty successes', async () => {
  const requestFor = (response) => createApiClient({ baseUrl: 'https://example.test', fetch: async () => response });
  await assert.rejects(requestFor(json({ error: {
    code: 'VALIDATION_ERROR', message: 'Invalid request', issues: [{ path: 'budgetPln', message: 'Invalid budget' }],
  } }, 400))('get', '/cities', {}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 400);
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.issues[0].path, 'budgetPln');
    return true;
  });
  for (const response of [new Response('<html>broken</html>'), json({ items: [] }), json({ data: null })]) {
    await assert.rejects(requestFor(response)('get', '/cities', {}), { code: 'INVALID_RESPONSE' });
  }
  await assert.rejects(requestFor(new Response('Bad gateway', { status: 502 }))('get', '/cities', {}), { status: 502, code: 'INVALID_RESPONSE' });
  await assert.rejects(requestFor(json({}, 503))('get', '/cities', {}), { status: 503, code: 'HTTP_ERROR' });
  assert.equal(await requestFor(new Response(null, { status: 204 }))('post', '/auth/logout', { body: { refreshToken: 'example' } }), undefined);
  const offline = createApiClient({ baseUrl: 'https://example.test', fetch: async () => { throw new TypeError('offline'); } });
  await assert.rejects(offline('get', '/cities', {}), { status: 0, code: 'NETWORK_ERROR' });
  const aborted = createApiClient({ baseUrl: 'https://example.test', fetch: async () => { throw new DOMException('Aborted', 'AbortError'); } });
  await assert.rejects(aborted('get', '/cities', {}), { name: 'AbortError' });
  await assert.rejects(createApiClient({ baseUrl: '' })('get', '/cities', {}), { code: 'CONFIGURATION_ERROR' });
});

test('planner adapter preserves API statistics, place identities and geometry', () => {
  const plan = displayPlan(routeFixture.data, { interests: ['MIXED'], budgetPln: 0, maxMinutes: 64, people: 1 });
  assert.equal(plan.title, routeFixture.data.title);
  assert.equal(plan.stats.durationMinutes, 64);
  assert.equal(plan.stops[1].walkMinutesFromPrevious, null);
  assert.deepEqual(plan.geometry, routeFixture.data.geometry);
});

test('browsing follows city list → stable route ID → embedded stops → independent Place ID', async () => {
  const routes = await api.fetchRoutes({ cityId: 'city_poznan' });
  const routePath = routeHref(routes[0].id);
  assert.equal(routePath, '/route/route_stare_miasto');
  const route = await api.fetchRoute(decodeURIComponent(routePath.slice('/route/'.length)));
  const itinerary = itineraryFromRoute(route);
  assert.equal(itinerary.backHref, routePath);
  assert.equal(itinerary.title, route.title);
  assert.deepEqual(itinerary.geometry, route.geometry);
  assert.deepEqual(itinerary.categoryIds, ['sightseeing', 'entertainment']);
  assert.deepEqual(itinerary.stops.map(({ position }) => position), [1, 2]);
  assert.deepEqual(itinerary.stops[0].categoryIds, route.stops[0].place.categoryIds);
  const placePath = placeHref(itinerary.stops[0].id);
  assert.equal(placePath, '/place/place_stary_rynek');
  const place = await api.fetchPlace(decodeURIComponent(placePath.slice('/place/'.length)));
  assert.deepEqual(place, route.stops[0].place);
  // The Place URL and resource are independent of the route and stop position.
  const anotherRoute = { ...route, id: 'route_another', stops: [
    { ...route.stops[1], position: 1 }, { ...route.stops[0], position: 2 },
  ] };
  assert.equal(placeHref(itineraryFromRoute(anotherRoute).stops[1].id), placePath);
  assert.equal((await api.fetchPlace('place_fara')).name, 'Fara Poznańska');
  assert.equal(itinerary.stops[0].visitMinutes, place.visitDurationMinutes);
  assert.equal(itinerary.stops[0].costPln, place.estimatedCostPln);
  assert.equal(itinerary.stops[0].address, place.address);
  assert.equal('walkMinutesFromPrevious' in itinerary.stops[1], false);
});

test('Explore filters match every API category and use supplied statistics with inclusive limits', async () => {
  const routes = await api.fetchRoutes({ cityId: 'city_poznan' });
  assert.equal(filterCuratedRoutes(routes, { categoryId: 'entertainment' }).length, 1);
  assert.equal(filterCuratedRoutes(routes, { categoryId: 'nature' }).length, 0);
  assert.equal(filterCuratedRoutes(routes, { term: '  POZNAN  ' }).length, 1);
  assert.equal(filterCuratedRoutes(routes, { term: 'sTArEgO' }).length, 1);
  assert.equal(filterCuratedRoutes(routes, { maxMinutes: 64, maxDistanceMeters: 250 }).length, 1);
  assert.deepEqual(filterCuratedRoutes(routes, { maxMinutes: 63 }), []);
  assert.deepEqual(filterCuratedRoutes(routes, { maxDistanceMeters: 249 }), []);
  assert.deepEqual(await api.fetchRoutes({ cityId: 'city_unknown' }), []);
  assert.deepEqual(filterCuratedRoutes([], {}), []);
});

test('direct resource navigation preserves opaque IDs and reports unavailable resources', async () => {
  assert.equal(placeHref('place_ABC-123'), '/place/place_ABC-123');
  assert.equal(routeHref('route_ABC-123'), '/route/route_ABC-123');
  await assert.rejects(api.fetchPlace('place_unavailable'), { status: 404, code: 'NOT_FOUND' });
  await assert.rejects(api.fetchRoute('route_unavailable'), { status: 404, code: 'NOT_FOUND' });
  const route = routeFixture.data;
  const withImage = { ...route, stops: [{ ...route.stops[0], place: {
    ...route.stops[0].place, imageUrl: 'https://example.test/place.jpg',
  } }, route.stops[1]] };
  assert.equal(itineraryFromRoute(withImage).stops[0].imageUrl, 'https://example.test/place.jpg');
});

test('unsupported legacy auth/saved features make no backend requests', async () => {
  assert.equal(await legacy.fetchMe(), null);
  await assert.rejects(legacy.signIn('example@test.pl', 'password'), { code: 'FEATURE_UNAVAILABLE' });
  await assert.rejects(legacy.fetchSavedPlans(), { code: 'FEATURE_UNAVAILABLE' });
});
