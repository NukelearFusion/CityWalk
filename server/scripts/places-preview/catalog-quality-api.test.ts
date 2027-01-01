import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectCatalog, type QualityPlace } from './catalog-quality.js';
const venue = (id: string, patch: Partial<QualityPlace> = {}): QualityPlace => ({
  id,
  cityId: 'poznan',
  name: id,
  latitude: 52.407,
  longitude: 16.932,
  categoryIds: ['food'],
  estimatedCostPln: 50,
  visitDurationMinutes: 30,
  isAvailable: true,
  provider: null,
  providerPlaceId: null,
  ...patch,
});
const schedule = {
  timezone: 'Europe/Warsaw',
  weekly: Array.from({ length: 7 }, () => []),
  exceptions: {},
  source: 'https://example.com/hours',
  checkedOn: '2026-12-10',
};
test('quality distinguishes missing/invalid budgets, free attractions and food estimates', () => {
  const report = inspectCatalog([
    venue('missing', { estimatedCostPln: null, visitDurationMinutes: null }),
    venue('invalid', { estimatedCostPln: -1, visitDurationMinutes: 0 }),
    venue('free', { estimatedCostPln: 0, categoryIds: ['nature'] }),
    venue('food-zero', { estimatedCostPln: 0 }),
    venue('fraction', { estimatedCostPln: 1.5, visitDurationMinutes: 1.5 }),
  ]);
  assert.deepEqual(
    report.issues.filter((x) => x.placeId === 'missing').map((x) => x.code),
    ['BUDGET_MISSING', 'VISIT_TIME_MISSING', 'HOURS_UNKNOWN'],
  );
  assert.deepEqual(
    report.issues.filter((x) => x.placeId === 'invalid').map((x) => x.code),
    ['BUDGET_INVALID', 'VISIT_TIME_INVALID', 'HOURS_UNKNOWN'],
  );
  assert.equal(
    report.issues.some((x) => x.placeId === 'free'),
    false,
  );
  assert.ok(report.issues.some((x) => x.placeId === 'food-zero' && x.code === 'FOOD_BUDGET_ZERO'));
  assert.ok(report.issues.some((x) => x.placeId === 'fraction' && x.code === 'VISIT_TIME_INVALID'));
});
test('quality separates absent hours, malformed schedules and confirmed closure', () => {
  const report = inspectCatalog([
    venue('unknown', { osmSource: { details: { openingSchedule: null } } }),
    venue('bad', { osmSource: { details: { openingSchedule: { weekly: '24/7' } } } }),
    venue('closed', { osmSource: { details: { openingSchedule: schedule } } }),
    venue('inactive', { isAvailable: false }),
  ]);
  assert.deepEqual(
    report.issues.map((x) => [x.placeId, x.code]),
    [
      ['bad', 'HOURS_INVALID'],
      ['inactive', 'HOURS_UNKNOWN'],
      ['unknown', 'HOURS_UNKNOWN'],
    ],
  );
  assert.equal(report.summary.availablePlacesWithIssues, 2);
});
test('duplicate detection preserves chain branches, city boundaries and source identity', () => {
  const rows = [
    venue('a', { name: '[DEMO] Café Łódź' }),
    venue('b', { name: 'Cafe Lodz', isAvailable: false }),
    venue('far', { name: 'Cafe Lodz', latitude: 52.5 }),
    venue('other-city', { name: 'Cafe Lodz', cityId: 'other' }),
    venue('source1', { provider: 'openstreetmap', providerPlaceId: 'node/1' }),
    venue('source2', {
      provider: 'openstreetmap',
      providerPlaceId: 'node/1',
      cityId: 'other',
      latitude: 53,
    }),
    venue('blank1', { name: '!!!' }),
    venue('blank2', { name: '!!!' }),
  ];
  const before = JSON.stringify(rows);
  const report = inspectCatalog(rows);
  assert.deepEqual(
    report.duplicateCandidates.map((x) => [x.placeIds, x.reason, x.bothAvailable]),
    [
      [['a', 'b'], 'NAME_AND_DISTANCE', false],
      [['source1', 'source2'], 'SOURCE_IDENTITY', true],
    ],
  );
  assert.equal(JSON.stringify(rows), before);
  assert.deepEqual(inspectCatalog([...rows].reverse()), report);
});
test('empty catalogue and invalid coordinates are safe', () => {
  assert.equal(inspectCatalog([]).summary.places, 0);
  assert.equal(
    inspectCatalog([venue('a', { name: 'same', latitude: NaN }), venue('b', { name: 'same' })])
      .duplicateCandidates.length,
    0,
  );
});
