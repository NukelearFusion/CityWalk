import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toRouteSummaryDto, toRouteDetailDto } from './mappers.ts';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/timing_no_database';
process.env.JWT_SECRET = 'timing-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'timing-test@example.com';
const { recalculateRouteStats } = await import('./service.ts');

const stops = [40, 15, 15, 15, 20].map((visitMinutes, i) => ({
  id: `stop_${i}`,
  position: i + 1,
  name: `Stop ${i}`,
  description: '',
  latitude: 52 + i * 0.001,
  longitude: 16,
  visitMinutes,
  category: 'SIGHTSEEING',
  address: '',
  costPln: 0,
  imageUrl: null,
}));
const route = {
  id: 'route_timing',
  slug: 'timing',
  name: 'Timing',
  summary: '',
  description: '',
  category: 'HISTORICAL',
  status: 'PUBLISHED',
  coverImageUrl: null,
  city: { id: 'city', name: 'Poznań', slug: 'poznan' },
  durationMinutes: 40,
  distanceMeters: 9999,
  stopCount: 99,
  costPln: 0,
  publishedAt: null,
  stops,
  images: [],
} as unknown as Parameters<typeof toRouteDetailDto>[0];

describe('route timing consistency', () => {
  it('replaces stale stored values and returns identical list/detail statistics', () => {
    const summary = toRouteSummaryDto(route);
    const detail = toRouteDetailDto(route);
    assert.deepEqual(summary.stats, detail.stats);
    assert.equal(detail.stats.visitDurationMinutes, 105);
    assert.equal(detail.stats.durationMinutes, detail.stats.totalDurationMinutes);
    assert.equal(
      detail.stats.totalDurationMinutes,
      detail.stats.visitDurationMinutes + detail.stats.walkingDurationMinutes,
    );
    assert.ok(detail.stats.totalDurationMinutes > 105);
    assert.equal(detail.stats.stopCount, 5);
    assert.equal(detail.stops[0]?.walkMinutesFromPrevious, null);
    assert.equal(
      detail.stops.reduce((sum, stop) => sum + (stop.walkMinutesFromPrevious ?? 0), 0),
      detail.stats.walkingDurationMinutes,
    );
  });
  it('persists the actual total when stops are recalculated', async () => {
    let update: unknown;
    const tx = {
      routeStop: { findMany: async () => stops },
      route: {
        update: async (value: unknown) => {
          update = value;
        },
      },
    };
    await recalculateRouteStats(
      tx as unknown as Parameters<typeof recalculateRouteStats>[0],
      route.id,
    );
    assert.equal(
      (update as { data: { durationMinutes: number } }).data.durationMinutes,
      toRouteSummaryDto(route).stats.totalDurationMinutes,
    );
  });
});
