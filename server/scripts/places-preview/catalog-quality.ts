import { scheduleSchema } from './opening-hours.js';
import { sameName, metres } from './reviewed-food-transfer.js';

export type QualityPlace = {
  id: string;
  cityId: string;
  name: string;
  latitude: number;
  longitude: number;
  categoryIds: string[];
  estimatedCostPln: number | null;
  visitDurationMinutes: number | null;
  isAvailable: boolean;
  provider: string | null;
  providerPlaceId: string | null;
  osmSource?: { details: unknown } | null;
};
type Code =
  | 'BUDGET_MISSING'
  | 'BUDGET_INVALID'
  | 'FOOD_BUDGET_ZERO'
  | 'VISIT_TIME_MISSING'
  | 'VISIT_TIME_INVALID'
  | 'HOURS_UNKNOWN'
  | 'HOURS_INVALID';
export function inspectCatalog(input: QualityPlace[]) {
  const places = [...input].sort((a, b) => a.id.localeCompare(b.id));
  const issues: { placeId: string; name: string; isAvailable: boolean; code: Code }[] = [];
  for (const p of places) {
    const add = (code: Code) =>
      issues.push({ placeId: p.id, name: p.name, isAvailable: p.isAvailable, code });
    const cost = p.estimatedCostPln;
    if (cost === null) add('BUDGET_MISSING');
    else if (!Number.isInteger(cost) || cost < 0) add('BUDGET_INVALID');
    else if (cost === 0 && p.categoryIds.includes('food')) add('FOOD_BUDGET_ZERO');
    const minutes = p.visitDurationMinutes;
    if (minutes === null) add('VISIT_TIME_MISSING');
    else if (!Number.isInteger(minutes) || minutes <= 0) add('VISIT_TIME_INVALID');
    // Hours are required for food venues; no schedule does not mean confirmed closed.
    if (p.categoryIds.includes('food')) {
      const details = p.osmSource?.details;
      const raw =
        details && typeof details === 'object' && 'openingSchedule' in details
          ? details.openingSchedule
          : undefined;
      if (raw === null || raw === undefined) add('HOURS_UNKNOWN');
      else if (!scheduleSchema.safeParse(raw).success) add('HOURS_INVALID');
    }
  }
  const duplicateCandidates: {
    placeIds: string[];
    reason: 'SOURCE_IDENTITY' | 'NAME_AND_DISTANCE';
    distanceMeters: number | null;
    bothAvailable: boolean;
  }[] = [];
  for (let i = 0; i < places.length; i++) {
    const a = places[i]!;
    for (const b of places.slice(i + 1)) {
      const identity =
        !!a.provider?.trim() &&
        !!a.providerPlaceId?.trim() &&
        a.provider === b.provider &&
        a.providerPlaceId === b.providerPlaceId;
      const coordinates =
        [a.latitude, b.latitude, a.longitude, b.longitude].every(Number.isFinite) &&
        [a.latitude, b.latitude].every((n) => Math.abs(n) <= 90) &&
        [a.longitude, b.longitude].every((n) => Math.abs(n) <= 180);
      const distance = coordinates ? metres(a, b) : null;
      const name =
        /[\p{L}\p{N}]/u.test(a.name.replace(/^\[DEMO\]\s*/i, '')) &&
        sameName(a.name.replace(/[łŁ]/g, 'l'), b.name.replace(/[łŁ]/g, 'l'));
      if (identity || (a.cityId === b.cityId && name && distance !== null && distance <= 200))
        duplicateCandidates.push({
          placeIds: [a.id, b.id],
          reason: identity ? 'SOURCE_IDENTITY' : 'NAME_AND_DISTANCE',
          distanceMeters: distance === null ? null : Math.round(distance),
          bothAvailable: a.isAvailable && b.isAvailable,
        });
    }
  }
  return {
    schemaVersion: 1,
    summary: {
      places: places.length,
      availablePlaces: places.filter((p) => p.isAvailable).length,
      placesWithIssues: new Set(issues.map((x) => x.placeId)).size,
      availablePlacesWithIssues: new Set(issues.filter((x) => x.isAvailable).map((x) => x.placeId))
        .size,
      duplicateCandidates: duplicateCandidates.length,
      issueCounts: Object.fromEntries(
        [...new Set(issues.map((x) => x.code))]
          .sort()
          .map((code) => [code, issues.filter((x) => x.code === code).length]),
      ),
    },
    issues,
    duplicateCandidates,
  };
}
