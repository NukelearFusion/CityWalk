import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  distanceBetween,
  estimateWalkingMinutes,
  estimateRouteTiming,
  pathLength,
} from '@citywalk/shared';

/**
 * The geometry behind route distance and duration (spec 4.1.16, 4.1.19), as
 * used by `recalculateRouteStats`.
 */
describe('route statistics', () => {
  const barbakan = { latitude: 50.0654, longitude: 19.9415 };
  const wawel = { latitude: 50.054, longitude: 19.9354 };

  it('measures a known distance within a few metres', () => {
    // Roughly 1.35 km in a straight line between the two landmarks.
    const metres = distanceBetween(barbakan, wawel);

    assert.ok(metres > 1300 && metres < 1400, `unexpected distance ${metres}`);
  });

  it('is symmetric and zero for the same point', () => {
    assert.equal(distanceBetween(barbakan, barbakan), 0);
    assert.equal(distanceBetween(barbakan, wawel), distanceBetween(wawel, barbakan));
  });

  it('sums the legs of a path in order', () => {
    const there = Math.round(distanceBetween(barbakan, wawel));

    assert.equal(pathLength([]), 0);
    assert.equal(pathLength([barbakan]), 0);
    assert.ok(Math.abs(pathLength([barbakan, wawel, barbakan]) - 2 * there) <= 1);
  });

  it('estimates walking time from distance plus time at each stop', () => {
    // 1500 m at 75 m/min is 20 minutes, plus 5 minutes at each of 3 stops.
    assert.equal(estimateWalkingMinutes(1500, 3), 35);
    // Never reports a zero-minute walk.
    assert.equal(estimateWalkingMinutes(0, 0), 1);
  });
});

describe('route visit and walking duration', () => {
  it('does not invent time for an empty route', () => {
    assert.deepEqual(estimateRouteTiming([]), {
      walkingDurationMinutes: 0,
      visitDurationMinutes: 0,
      totalDurationMinutes: 0,
    });
  });
  it('counts the actual visit duration for a single stop', () => {
    assert.deepEqual(estimateRouteTiming([{ latitude: 52, longitude: 16, visitMinutes: 40 }]), {
      walkingDurationMinutes: 0,
      visitDurationMinutes: 40,
      totalDurationMinutes: 40,
    });
  });
  it('keeps all 105 visit minutes instead of a five-minute allowance per stop', () => {
    const stops = [40, 15, 15, 15, 20].map((visitMinutes, i) => ({
      latitude: 52 + i * 0.001,
      longitude: 16,
      visitMinutes,
    }));
    const timing = estimateRouteTiming(stops);
    assert.equal(timing.visitDurationMinutes, 105);
    assert.ok(timing.walkingDurationMinutes > 0);
    assert.equal(timing.totalDurationMinutes, 105 + timing.walkingDurationMinutes);
  });
  it('does not add walking time between identical coordinates', () => {
    const timing = estimateRouteTiming([
      { latitude: 52, longitude: 16, visitMinutes: 10 },
      { latitude: 52, longitude: 16, visitMinutes: 20 },
    ]);
    assert.equal(timing.walkingDurationMinutes, 0);
    assert.equal(timing.totalDurationMinutes, 30);
  });
});
