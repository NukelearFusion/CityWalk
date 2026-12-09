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
  require.resolve('typescript/bin/tsc'), '--target', 'ES2022',
  '--module', 'Node16', '--moduleResolution', 'node16', '--strict', '--skipLibCheck',
  '--types', 'node', '--rootDir', 'src', '--outDir', build,
  'src/api/client.ts', 'src/api/presentation.ts', 'src/api/legacy.ts', 'src/lib/browse.ts', 'src/lib/generator.ts', 'src/lib/budget.ts',
], { cwd: path.resolve(__dirname, '..'), stdio: 'inherit' });

process.env.EXPO_PUBLIC_API_MOCK = 'true';
const { createApiClient, ApiError } = require(path.join(build, 'api/transport.js'));
const api = require(path.join(build, 'api/client.js'));
const { routeHref, placeHref, filterCuratedRoutes, itineraryFromRoute, itineraryFromGeneratedRoute } = require(path.join(build, 'lib/browse.js'));
const { routeFixture, generatedRouteFixtures } = require(path.join(build, 'api/mock-data.js'));
const {
  validateGenerationRequest, buildGenerationRequest, GenerationValidationError,
  createRouteGenerator, generationFailure, regenerationRequest, restoreGeneratorPreferences, WALKING_LIMITS, INTEREST_CATEGORY_IDS,
} = require(path.join(build, 'lib/generator.js'));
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

test('generated route viewer preserves ordered Places, every category, and API geometry', () => {
  const itinerary = itineraryFromGeneratedRoute(generatedRouteFixtures[0]);
  assert.equal(itinerary.backHref, '/plan/route');
  assert.equal(itinerary.title, generatedRouteFixtures[0].title);
  assert.deepEqual(itinerary.stops.map(({ id }) => id), generatedRouteFixtures[0].stops.map(({ place }) => place.id));
  assert.deepEqual(itinerary.categoryIds, generatedRouteFixtures[0].categoryIds);
  assert.deepEqual(itinerary.stops[0].categoryIds, generatedRouteFixtures[0].stops[0].place.categoryIds);
  assert.equal('walkMinutesFromPrevious' in itinerary.stops[1], false);
  assert.equal('reason' in itinerary.stops[0], false);
  assert.deepEqual(itinerary.geometry, generatedRouteFixtures[0].geometry);
});

test('generator validates contract bounds and types before making a request', async () => {
  const input = { ...preferences, categoryIds: ['sightseeing', 'food'], maxMinutes: 180 };
  for (const budgetPln of [0, 100000]) {
    for (const maxMinutes of [30, 720]) assert.deepEqual(validateGenerationRequest({ ...input, budgetPln, maxMinutes }), []);
  }
  const invalid = [
    ['cityId', ''], ['cityId', 'id with spaces'], ['cityId', 'a'.repeat(65)],
    ['categoryIds', []], ['categoryIds', ['MIXED']], ['categoryIds', ['food', 'food']],
    ['categoryIds', ['sightseeing', 'food', 'entertainment', 'nature', 'food']],
    ['budgetPln', -1], ['budgetPln', 100001], ['budgetPln', 1.5], ['budgetPln', '100'], ['budgetPln', NaN],
    ['maxMinutes', null], ['maxMinutes', 29], ['maxMinutes', 721], ['maxMinutes', 30.5], ['maxMinutes', '60'],
    ['walkingIntensity', 'extreme'], ['walkingIntensity', null],
    ['excludePlaceIds', ['a', 'a']], ['excludePlaceIds', ['invalid id']],
    ['excludePlaceIds', Array.from({ length: 51 }, (_, index) => `place_${index}`)],
    ['people', 2], ['budgetMode', 'group'],
  ];
  let calls = 0;
  const run = createRouteGenerator(async () => { calls++; return generatedRouteFixtures[0]; });
  for (const [field, value] of invalid) {
    const body = { ...input, [field]: value };
    assert.ok(validateGenerationRequest(body).some(({ path }) => path === field), field);
    await assert.rejects(run(body), (error) => error instanceof GenerationValidationError);
  }
  assert.equal(calls, 0);
  const exclusions = Array.from({ length: 50 }, (_, index) => `place_${index}`);
  assert.deepEqual(validateGenerationRequest({ ...input, excludePlaceIds: exclusions }), []);
  assert.equal('excludePlaceIds' in buildGenerationRequest({ ...input, excludePlaceIds: [] }), false);
});

test('restored preferences contain only supported per-person fields', () => {
  const restored = restoreGeneratorPreferences({
    categoryIds: ['food', 'MIXED', 'food', 'sightseeing'], budgetPln: 95,
    maxMinutes: null, walkingIntensity: 'high', budgetMode: 'group', people: 4,
  });
  assert.deepEqual(restored, {
    categoryIds: ['sightseeing', 'food'], budgetPln: 95, maxMinutes: 180, walkingIntensity: 'high',
  });
  assert.equal(restoreGeneratorPreferences({ budgetPln: -1 }).budgetPln, 150);
  assert.equal(restoreGeneratorPreferences({ walkingIntensity: 'invalid' }).walkingIntensity, 'medium');
});

test('complete fixed generation fixtures respect categories, budget, duration and intensity', async () => {
  for (const fixture of generatedRouteFixtures) {
    const { statistics, stops, geometry } = fixture;
    assert.equal(statistics.stopCount, stops.length);
    assert.equal(statistics.visitDurationMinutes, stops.reduce((sum, { place }) => sum + place.visitDurationMinutes, 0));
    assert.equal(statistics.estimatedCostPln, stops.reduce((sum, { place }) => sum + place.estimatedCostPln, 0));
    assert.equal(statistics.totalDurationMinutes, statistics.visitDurationMinutes + statistics.walkingDurationMinutes);
    assert.deepEqual(stops.map(({ position }) => position), [1, 2]);
    const categories = ['sightseeing', 'food', 'entertainment', 'nature']
      .filter((id) => stops.some(({ place }) => place.categoryIds.includes(id)));
    assert.deepEqual(fixture.categoryIds, categories);
    assert.equal(geometry.type, 'LineString');
    assert.ok(geometry.coordinates.length >= 2);
    assert.deepEqual(geometry.coordinates[0], [stops[0].place.longitude, stops[0].place.latitude]);
    assert.deepEqual(geometry.coordinates.at(-1), [stops.at(-1).place.longitude, stops.at(-1).place.latitude]);
    for (const [longitude, latitude] of geometry.coordinates) {
      assert.ok(Number.isFinite(longitude) && Math.abs(longitude) <= 180);
      assert.ok(Number.isFinite(latitude) && Math.abs(latitude) <= 90);
    }
    for (const { place } of stops) assert.deepEqual(await api.fetchPlace(place.id), place);
  }
  const foodRequest = { ...preferences, categoryIds: ['food'], budgetPln: 95, maxMinutes: 105 };
  const food = await api.generateRoute(foodRequest);
  assert.equal(food.statistics.estimatedCostPln, 95);
  await assert.rejects(api.generateRoute({ ...foodRequest, budgetPln: 94 }), { code: 'NO_FEASIBLE_ROUTE' });
  await assert.rejects(api.generateRoute({ ...foodRequest, maxMinutes: 104 }), { code: 'NO_FEASIBLE_ROUTE' });
  const natureRequest = { ...preferences, categoryIds: ['nature'], maxMinutes: 180 };
  await assert.rejects(api.generateRoute(natureRequest), { code: 'NO_FEASIBLE_ROUTE' });
  for (const walkingIntensity of ['medium', 'high']) {
    const result = await api.generateRoute({ ...natureRequest, walkingIntensity });
    assert.ok(result.statistics.distanceMeters <= WALKING_LIMITS[walkingIntensity]);
    assert.ok(result.stops.every(({ place }) => place.categoryIds.includes('nature')));
  }
});

test('regeneration uses the successful snapshot and optional hard exclusions without backend persistence or jobs', async () => {
  const run = createRouteGenerator(api.generateRoute);
  const first = await run({ ...preferences, categoryIds: ['sightseeing', 'food'], maxMinutes: 180 });
  const ids = first.route.stops.map(({ place }) => place.id);
  const nextRequest = regenerationRequest(first.request, ids);
  assert.deepEqual(nextRequest.categoryIds, first.request.categoryIds);
  assert.equal(nextRequest.budgetPln, first.request.budgetPln);
  assert.equal(nextRequest.walkingIntensity, first.request.walkingIntensity);
  const next = await run(nextRequest);
  assert.ok(next.route.stops.every(({ place }) => !ids.includes(place.id)));
  assert.equal('id' in next.route, false);
  assert.equal('jobId' in next.route, false);
  const withoutExclusions = regenerationRequest(next.request);
  assert.equal('excludePlaceIds' in withoutExclusions, false);
  assert.equal((await run(withoutExclusions)).route.title, first.route.title);
  const before = JSON.stringify(next);
  const allIds = [...new Set(generatedRouteFixtures.flatMap((route) => route.stops.map(({ place }) => place.id)))];
  await assert.rejects(run(regenerationRequest(next.request, allIds)), { code: 'NO_FEASIBLE_ROUTE' });
  assert.equal(JSON.stringify(next), before);
});

test('double taps submit once, capture immutable preferences and unlock after failures', async () => {
  let resolve;
  let calls = 0;
  const run = createRouteGenerator(async () => {
    calls++;
    return new Promise((done) => { resolve = done; });
  });
  const form = { ...preferences, categoryIds: ['sightseeing'], maxMinutes: 180 };
  const pending = run(form);
  assert.equal(await run(form), null);
  assert.equal(calls, 1);
  form.categoryIds.push('nature');
  form.maxMinutes = 30;
  resolve(generatedRouteFixtures[0]);
  const result = await pending;
  assert.deepEqual(result.request.categoryIds, ['sightseeing']);
  assert.equal(result.request.maxMinutes, 180);
  let attempts = 0;
  const retry = createRouteGenerator(async () => {
    if (++attempts === 1) throw new ApiError(503, 'Provider unavailable', 'SERVICE_UNAVAILABLE');
    return generatedRouteFixtures[0];
  });
  await assert.rejects(retry(preferences), { code: 'SERVICE_UNAVAILABLE' });
  assert.equal((await retry(preferences)).route.title, generatedRouteFixtures[0].title);
  assert.equal(attempts, 2);
});

test('validation, infeasibility, network and provider failures remain distinct and retryable', async () => {
  const issue = { path: 'budgetPln', message: 'Invalid budget' };
  assert.deepEqual(generationFailure(new GenerationValidationError([issue])), { kind: 'validation', issues: [issue] });
  assert.deepEqual(generationFailure(new ApiError(400, 'Invalid', 'VALIDATION_ERROR', [issue])), { kind: 'validation', issues: [issue] });
  assert.equal(generationFailure(new ApiError(422, 'No route', 'NO_FEASIBLE_ROUTE')).kind, 'no-feasible-route');
  assert.equal(generationFailure(new ApiError(422, 'Unsupported city', 'CITY_NOT_SUPPORTED')).kind, 'city-not-supported');
  for (const status of [502, 503]) {
    const request = createApiClient({ baseUrl: 'https://example.test', fetch: async () => new Response('Unavailable', { status }) });
    try {
      await request('post', '/route-generator', { body: preferences });
      assert.fail('Expected provider failure');
    } catch (error) { assert.equal(generationFailure(error).kind, 'provider'); }
  }
  const offline = createApiClient({ baseUrl: 'https://example.test', fetch: async () => { throw new TypeError('Offline'); } });
  await assert.rejects(offline('post', '/route-generator', { body: preferences }), (error) => generationFailure(error).kind === 'network');
  await assert.rejects(api.generateRoute({ ...preferences, budgetPln: -1 }), (error) => {
    assert.equal(error.status, 400);
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.issues[0].path, 'budgetPln');
    return true;
  });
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


test('approved interests use real category IDs and discard retired wizard choices on restore', () => {
  assert.deepEqual(INTEREST_CATEGORY_IDS, ['sightseeing', 'food', 'entertainment']);
  const selected = restoreGeneratorPreferences({ categoryIds: [...INTEREST_CATEGORY_IDS, 'nature', 'MIXED', 'food'] });
  assert.deepEqual(selected.categoryIds, INTEREST_CATEGORY_IDS);
  assert.deepEqual(validateGenerationRequest({ ...preferences, categoryIds: [...INTEREST_CATEGORY_IDS] }), []);
  // Nature is still valid transport data and must remain readable in existing routes.
  assert.deepEqual(validateGenerationRequest({ ...preferences, categoryIds: ['nature'] }), []);
});

const { budgetAmount, restoreBudgetInput, validBudget, BUDGET_TIERS } = require(path.join(build, 'lib/budget.js'));

test('only the active budget draft controls validation and route generation', async () => {
  const input = { mode: 'custom', presetAmount: 150, customText: '' };
  assert.equal(validBudget(budgetAmount(input)), false);
  const preset = { ...input, mode: 'preset' };
  assert.equal(budgetAmount(preset), 150);
  assert.equal(validBudget(budgetAmount(preset)), true);
  const custom = { ...preset, mode: 'custom', customText: '95' };
  assert.equal(budgetAmount(custom), 95);
  const request = buildGenerationRequest({ ...preferences, categoryIds: ['food'], maxMinutes: 105, budgetPln: budgetAmount(custom) });
  assert.equal(request.budgetPln, 95);
  assert.equal('budgetInput' in request, false);
  assert.equal('people' in request, false);
  assert.equal((await api.generateRoute(request)).statistics.estimatedCostPln, 95);
  assert.equal(budgetAmount({ ...custom, mode: 'preset' }), 150);
  assert.equal(budgetAmount(custom), 95);
});

test('budget presets preserve existing amounts, custom bounds and independent persisted drafts', () => {
  assert.deepEqual(BUDGET_TIERS.map(({ amount }) => amount), [0, 100, 150, 300]);
  for (const customText of ['', ' ', '-1', '1.5', '1e2', 'Infinity', '100001']) {
    assert.equal(validBudget(budgetAmount({ mode: 'custom', presetAmount: 150, customText })), false, customText);
  }
  for (const amount of [0, 1, 100000]) {
    const draft = { mode: 'custom', presetAmount: 300, customText: String(amount) };
    assert.equal(budgetAmount(draft), amount);
    assert.equal(validBudget(amount), true);
    assert.deepEqual(restoreBudgetInput(JSON.parse(JSON.stringify(draft)), 150), draft);
  }
  assert.deepEqual(restoreBudgetInput(undefined, 95), { mode: 'custom', presetAmount: 150, customText: '95' });
  assert.deepEqual(restoreBudgetInput(undefined, 100), { mode: 'preset', presetAmount: 100, customText: '100' });
  const invalidDraft = { mode: 'custom', presetAmount: 150, customText: '' };
  assert.deepEqual(restoreBudgetInput(invalidDraft, 150), invalidDraft);
  assert.equal(validBudget(budgetAmount(restoreBudgetInput(invalidDraft, 150))), false);
});

test('timeline and map receive the same position order without mutating API resources', () => {
  const source = generatedRouteFixtures[0];
  const reversed = { ...source, stops: [...source.stops].reverse() };
  const itinerary = itineraryFromGeneratedRoute(reversed);
  assert.deepEqual(itinerary.stops.map(({ position }) => position), [1, 2]);
  assert.deepEqual(reversed.stops.map(({ position }) => position), [2, 1]);
  assert.deepEqual(itinerary.geometry, source.geometry);
  assert.equal(itinerary.stops[1].name, source.stops[1].place.name);
});


test('English and Polish retain the same translation keys and interpolation placeholders', () => {
  const { readFileSync } = require('node:fs');
  const { runInNewContext } = require('node:vm');
  const ts = require('typescript');
  const source = readFileSync(path.resolve(__dirname, '../src/i18n/translations.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const output = {};
  runInNewContext(compiled, { exports: output });
  const placeholders = (message) => [...message.matchAll(/%\{(\w+)\}/g)].map((match) => match[1]).sort();
  const compare = (en, pl, prefix = '') => {
    assert.deepEqual(Object.keys(en).sort(), Object.keys(pl).sort(), prefix);
    for (const key of Object.keys(en)) {
      if (typeof en[key] === 'string') {
        assert.ok(pl[key].length > 0, `${prefix}.${key}`);
        assert.deepEqual(placeholders(en[key]), placeholders(pl[key]), `${prefix}.${key}`);
      } else compare(en[key], pl[key], `${prefix}.${key}`);
    }
  };
  compare(output.catalogues.en, output.catalogues.pl);
  assert.match(output.catalogues.pl.home.subtitle, /ł/);
});
