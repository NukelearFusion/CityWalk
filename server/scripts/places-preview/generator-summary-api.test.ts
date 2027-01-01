import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGenerationTrace } from './generator.js';
import { summarizeGeneration } from './generator-diagnostic-summary.js';

test('summary counts overlapping reasons per place/sequence rather than summing exclusions', () => {
  const trace = newGenerationTrace();
  trace.places = [
    { placeId: 'a', reasons: ['UNAVAILABLE', 'INDIVIDUAL_BUDGET', 'UNAVAILABLE'] },
    { placeId: 'b', reasons: ['INDIVIDUAL_BUDGET'] },
    { placeId: 'c', reasons: [] },
  ];
  trace.attempts = [
    { placeIds: ['a', 'b'], phase: 'pair', reasons: ['COMBINED_BUDGET', 'COMBINED_VISIT_TIME'] },
    { placeIds: ['b', 'c'], phase: 'pair', reasons: [] },
    { placeIds: ['b', 'c', 'a'], phase: 'extension', reasons: ['COMBINED_BUDGET'] },
  ];
  const before = JSON.stringify(trace);
  assert.deepEqual(summarizeGeneration(trace, ['b', 'c']), {
    inventoryInspected: true,
    inspectedPlaces: 3,
    placesWithInitialReasons: 2,
    initialReasonCounts: { INDIVIDUAL_BUDGET: 2, UNAVAILABLE: 1 },
    recordedSequences: 3,
    rejectedSequences: 2,
    attemptReasonCounts: { COMBINED_BUDGET: 2, COMBINED_VISIT_TIME: 1 },
    selectedStops: 2,
  });
  assert.equal(JSON.stringify(trace), before);
});
test('summary distinguishes uninspected inventory from an inspected empty city', () => {
  for (const reason of ['CITY_NOT_SUPPORTED', 'DIAGNOSTIC_CAPACITY']) {
    const trace = newGenerationTrace();
    trace.failureReason = reason;
    assert.equal(summarizeGeneration(trace).inventoryInspected, false);
    assert.equal(summarizeGeneration(trace).selectedStops, 0);
  }
  const empty = newGenerationTrace();
  empty.failureReason = 'INSUFFICIENT_COMPLETE_CANDIDATES';
  assert.equal(summarizeGeneration(empty).inventoryInspected, true);
  assert.equal(summarizeGeneration(empty).inspectedPlaces, 0);
});
test('provider calls and omitted attempts are never counted as recorded or rejected sequences', () => {
  const trace = newGenerationTrace();
  trace.failureReason = 'WALKING_PROVIDER_UNAVAILABLE';
  trace.providerCalls = 1;
  assert.equal(summarizeGeneration(trace).recordedSequences, 0);
  assert.equal(summarizeGeneration(trace).rejectedSequences, 0);
  assert.deepEqual(summarizeGeneration(trace).attemptReasonCounts, {});
});
