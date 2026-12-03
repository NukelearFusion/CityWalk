const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const build = mkdtempSync(path.join(tmpdir(), 'trasa-map-test-'));
after(() => rmSync(build, { recursive: true, force: true }));
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--target', 'ES2022',
  '--module', 'Node16', '--moduleResolution', 'node16', '--strict', '--skipLibCheck', '--types', 'node',
  '--rootDir', 'src', '--outDir', build, 'src/lib/map.ts', 'src/lib/browse.ts', 'src/api/mock-data.ts',
], { cwd: root, stdio: 'inherit' });
const { prepareRouteMap, mapboxTokenStatus, mapLoadingFailure } = require(path.join(build, 'lib/map.js'));
const { itineraryFromGeneratedRoute, itineraryFromRoute } = require(path.join(build, 'lib/browse.js'));
const { routeFixture, generatedRouteFixtures } = require(path.join(build, 'api/mock-data.js'));

test('curated and generated maps preserve backend LineStrings and ordered Place markers', () => {
  const itineraries = [itineraryFromRoute(routeFixture.data), ...generatedRouteFixtures.map(itineraryFromGeneratedRoute)];
  for (const itinerary of itineraries) {
    const map = prepareRouteMap(itinerary.stops, itinerary.geometry);
    assert.equal(map.status, 'ready');
    assert.equal(map.geometry, itinerary.geometry);
    assert.deepEqual(map.points.map(({ id, position }) => ({ id, position })),
      itinerary.stops.map(({ id, position }) => ({ id, position })));
    assert.ok(map.geometry.coordinates.length > map.points.length);
    for (const [longitude, latitude] of map.geometry.coordinates) {
      assert.ok(longitude >= map.bounds.sw[0] && longitude <= map.bounds.ne[0]);
      assert.ok(latitude >= map.bounds.sw[1] && latitude <= map.bounds.ne[1]);
    }
  }
});

test('camera bounds include bends and markers without building a path between stops', () => {
  const points = [
    { id: 'b', position: 2, name: 'B', longitude: 12, latitude: 52 },
    { id: 'a', position: 1, name: 'A', longitude: 10, latitude: 50 },
  ];
  const geometry = { type: 'LineString', coordinates: [[10, 50], [15, 54], [12, 52]] };
  const map = prepareRouteMap(points, geometry);
  assert.equal(map.status, 'ready');
  assert.deepEqual(map.bounds, { ne: [15, 54], sw: [10, 50] });
  assert.deepEqual(map.points.map(({ id }) => id), ['a', 'b']);
  assert.equal(points[0].id, 'b'); // Input ordering is never mutated.
  assert.equal(map.geometry, geometry);
  assert.equal(prepareRouteMap(points, undefined).status, 'missing-geometry');
  assert.equal(prepareRouteMap([], geometry).status, 'ready');
  const stationary = prepareRouteMap([], { type: 'LineString', coordinates: [[180, 90], [180, 90]] });
  assert.ok(stationary.bounds.ne[0] > stationary.bounds.sw[0]);
  assert.ok(stationary.bounds.ne[1] > stationary.bounds.sw[1]);
  assert.ok(stationary.bounds.ne[0] <= 180 && stationary.bounds.ne[1] <= 90);
});

test('invalid route and marker coordinates never reach a map SDK', () => {
  for (const coordinates of [[], [[0, 0]], [[0, 0], [181, 0]], [[0, 0], [0, -91]],
    [[0, 0], [NaN, 0]], [[0, 0], [0, Infinity]], [[0, 0], ['16', 52]],
    [[0, 0], [16, 52, 1]], [null, [0, 0]]]) {
    assert.equal(prepareRouteMap([], { type: 'LineString', coordinates }).status, 'invalid-coordinates');
  }
  assert.equal(prepareRouteMap([], { type: 'Polygon', coordinates: [[0, 0], [1, 1]] }).status, 'invalid-coordinates');
  const itinerary = itineraryFromRoute(routeFixture.data);
  for (const patch of [{ longitude: Infinity }, { latitude: 91 }, { latitude: '52' }, { position: 0 }, { position: 1.5 }, { position: 51 }]) {
    assert.equal(prepareRouteMap([{ ...itinerary.stops[0], ...patch }], itinerary.geometry).status, 'invalid-coordinates');
  }
  assert.equal(prepareRouteMap([itinerary.stops[0], itinerary.stops[0]], itinerary.geometry).status, 'invalid-coordinates');
});

test('Mapbox token syntax and authorization failures have explicit states without echoing tokens', () => {
  assert.equal(mapboxTokenStatus(undefined), 'missing-token');
  assert.equal(mapboxTokenStatus('   '), 'missing-token');
  for (const token of ['sk.private.secret', 'invalid', 'pk.not-complete', 'pk.payload.signature?x=1']) {
    assert.equal(mapboxTokenStatus(token), 'invalid-token');
  }
  assert.equal(mapboxTokenStatus('pk.public-payload.signature_123'), null);
  assert.equal(mapLoadingFailure({ error: 'HTTP status code 401' }), 'invalid-token');
  assert.equal(mapLoadingFailure({ error: '403 Forbidden' }), 'invalid-token');
  assert.equal(mapLoadingFailure({ error: 'Invalid access token' }), 'invalid-token');
  assert.equal(mapLoadingFailure({ error: 'Network request timed out' }), 'load-error');
  assert.equal(mapLoadingFailure(undefined), 'load-error');
});

test('Expo config uses native Mapbox and development builds while web keeps Leaflet', () => {
  const app = JSON.parse(readFileSync(path.join(root, 'app.json'))).expo;
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json')));
  const eas = JSON.parse(readFileSync(path.join(root, 'eas.json')));
  assert.ok(app.plugins.includes('@rnmapbox/maps'));
  assert.ok(app.plugins.includes('expo-dev-client'));
  assert.ok(app.plugins.every((plugin) => typeof plugin === 'string' ||
    (Array.isArray(plugin) && plugin.length === 2)), 'Each Expo plugin must have its own entry');
  assert.ok(!app.plugins.some((plugin) => Array.isArray(plugin) && plugin[1]?.ios?.enableSceneSupport),
    'SDK 58 uses its built-in scene lifecycle without the SDK 57 opt-in');
  assert.ok(app.plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'));
  assert.ok(pkg.dependencies['@rnmapbox/maps']);
  assert.ok(pkg.dependencies['expo-dev-client']);
  assert.equal(pkg.dependencies['react-native-maps'], undefined);
  assert.ok(pkg.dependencies.leaflet);
  assert.equal(eas.build.development.developmentClient, true);
  assert.equal(eas.build['development-simulator'].ios.simulator, true);
  assert.equal(pkg.scripts.ios, 'expo run:ios');
  assert.equal(pkg.scripts.android, 'expo run:android');
});
