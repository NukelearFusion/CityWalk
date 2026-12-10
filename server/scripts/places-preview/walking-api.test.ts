import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRouteService } from './walking.js';

const places = [
  { latitude: 52.4, longitude: 16.9, visitDurationMinutes: 15, estimatedCostPln: 4 },
  { latitude: 52.41, longitude: 16.91, visitDurationMinutes: 20, estimatedCostPln: 7 },
];
const result = () => ({
  features: [
    {
      geometry: {
        type: 'LineString',
        coordinates: [
          [16.9, 52.4],
          [16.905, 52.405],
          [16.91, 52.41],
        ],
      },
      properties: { summary: { distance: 1200.1, duration: 601 }, way_points: [0, 2] },
    },
  ],
});
const rejects = (promise: Promise<unknown>, code: string) =>
  assert.rejects(
    promise,
    (e: unknown) => typeof e === 'object' && e !== null && 'code' in e && e.code === code,
  );

test('walking provider sends ordered longitude/latitude with pedestrian profile and bounded timeout', async () => {
  const transport: typeof fetch = async (url, options) => {
    assert.equal(
      String(url),
      'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson',
    );
    assert.equal(options?.redirect, 'error');
    assert.ok(options?.signal);
    assert.equal(new Headers(options?.headers).get('Authorization'), 'test-key');
    assert.equal(JSON.parse(String(options?.body)).instructions, true);
    assert.deepEqual(JSON.parse(String(options?.body)).coordinates, [
      [16.9, 52.4],
      [16.91, 52.41],
    ]);
    return Response.json(result());
  };
  const data = await openRouteService('test-key', transport)(places);
  assert.equal(data.geometry.coordinates.length, 3);
  assert.deepEqual(data.statistics, {
    distanceMeters: 1201,
    walkingDurationMinutes: 11,
    visitDurationMinutes: 35,
    totalDurationMinutes: 46,
    estimatedCostPln: 11,
    stopCount: 2,
  });
});
test('missing key fails without contacting provider', async () => {
  await rejects(
    openRouteService(undefined, async () => {
      throw new Error('must not call');
    })(places),
    'ROUTING_NOT_CONFIGURED',
  );
});
test('invalid stop counts fail before provider call', async () => {
  for (const input of [[], [places[0]!], Array(51).fill(places[0])])
    await rejects(openRouteService('key')(input), 'INVALID_ROUTE');
});
for (const status of [401, 429, 500])
  test(`provider ${status} becomes safe service error`, async () => {
    await rejects(
      openRouteService(
        'key',
        async () => new Response('secret upstream detail', { status }),
      )(places),
      'ROUTING_UNAVAILABLE',
    );
  });
test('timeouts and malformed JSON never fall back to a straight line', async () => {
  await rejects(
    openRouteService('key', async () => {
      throw new Error('timeout');
    })(places),
    'ROUTING_UNAVAILABLE',
  );
  await rejects(
    openRouteService('key', async () => new Response('invalid'))(places),
    'ROUTING_UNAVAILABLE',
  );
});
test('rejects broken geometry, invalid statistics and missing or unordered stops', async () => {
  const cases = [
    { ...result(), features: [] },
    (() => {
      const r = result();
      r.features[0]!.properties.summary.duration = -1;
      return r;
    })(),
    (() => {
      const r = result();
      r.features[0]!.geometry.coordinates[0] = [181, 52];
      return r;
    })(),
    (() => {
      const r = result();
      r.features[0]!.properties.way_points = [0, 1];
      return r;
    })(),
    (() => {
      const r = result();
      r.features[0]!.properties.way_points = [2, 0];
      return r;
    })(),
  ];
  for (const value of cases)
    await rejects(
      openRouteService('key', async () => Response.json(value))(places),
      'ROUTING_UNAVAILABLE',
    );
});

test('provider exposes per-leg times and rejects inconsistent segment totals', async () => {
  const raw = result();
  const properties = raw.features[0]!.properties as (typeof raw.features)[0]['properties'] & {
    segments?: { duration: number }[];
  };
  properties.segments = [{ duration: 601 }];
  const data = await openRouteService('key', async () => Response.json(raw))(places);
  assert.deepEqual(data.legDurationsMinutes, [11]);
  properties.segments = [{ duration: 10 }];
  await rejects(
    openRouteService('key', async () => Response.json(raw))(places),
    'ROUTING_UNAVAILABLE',
  );
});
