import type { GenerationTrace } from './generator.js';

function reasonCounts(rows: { reasons: string[] }[]) {
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const code of new Set(row.reasons)) counts.set(code, (counts.get(code) ?? 0) + 1);
  return Object.fromEntries([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/** Counts describe the trace, never untested routes or uninspected catalogue rows. */
export function summarizeGeneration(trace: GenerationTrace, selectedPlaceIds: string[] = []) {
  return {
    inventoryInspected: !['CITY_NOT_SUPPORTED', 'DIAGNOSTIC_CAPACITY'].includes(
      trace.failureReason ?? '',
    ),
    inspectedPlaces: trace.places.length,
    placesWithInitialReasons: trace.places.filter((p) => p.reasons.length > 0).length,
    initialReasonCounts: reasonCounts(trace.places),
    recordedSequences: trace.attempts.length,
    rejectedSequences: trace.attempts.filter((a) => a.reasons.length > 0).length,
    attemptReasonCounts: reasonCounts(trace.attempts),
    selectedStops: selectedPlaceIds.length,
  };
}
