import { categoryColors, type CategoryKey, type TileTone } from '@/theme';
import type { CategoryId } from '@/types/api';
import type { Itinerary, ItineraryStop, StopCategory } from '@/types/itinerary';
import { categoryTone, routeTone } from './tone';

export { itineraryFromRoute } from './browse';

const STOP_TONE: Record<StopCategory, TileTone> = {
  SIGHTSEEING: 'sage',
  FOOD: 'blush',
  ENTERTAINMENT: 'stone',
  NATURE: 'mint',
};

const STOP_CATEGORY_KEY: Record<StopCategory, CategoryKey> = {
  SIGHTSEEING: 'sightseeing',
  FOOD: 'food',
  ENTERTAINMENT: 'entertainment',
  NATURE: 'nature',
};

/** Tile colour of a stop: its own category if known, else the route's theme. */
export function stopTone(stop: ItineraryStop, itinerary: Itinerary): TileTone {
  if (stop.categoryIds?.length) return categoryTone(stop.categoryIds[0]);
  if (stop.category) return STOP_TONE[stop.category];
  return itinerary.routeCategory ? routeTone(itinerary.routeCategory) : 'sand';
}

/** The kind of place that colours a stop's marker, if the stop has one. */
export function stopCategory(stop: ItineraryStop): CategoryKey | undefined {
  if (stop.categoryIds?.length) return stop.categoryIds[0] as CategoryId;
  if (stop.category) return STOP_CATEGORY_KEY[stop.category];
  return undefined;
}

/** Marker colour of a stop; ink when its kind is unknown. */
export function stopColor(stop: ItineraryStop): string | undefined {
  const category = stopCategory(stop);
  return category ? categoryColors[category].color : undefined;
}

/** Straight-line metres between two coordinates (haversine). */
function metresBetween(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/**
 * Minutes on foot before each stop, for the "4 min walk" captions, keyed by
 * stop ID. A stop's own figure wins; otherwise the route's walking total is
 * shared between the legs in proportion to their straight-line length, so the
 * captions always add up to the total the API reports.
 */
export function legWalkMinutes(itinerary: Itinerary): Map<string, number> {
  const { stops, walkingMinutes } = itinerary;
  const legs = stops.map((stop, index) =>
    index === 0 ? 0 : metresBetween(stops[index - 1]!, stop),
  );
  const total = legs.reduce((sum, leg) => sum + leg, 0);
  const result = new Map<string, number>();
  stops.forEach((stop, index) => {
    if (index === 0) return;
    if (stop.walkMinutesFromPrevious !== undefined) {
      result.set(stop.id, stop.walkMinutesFromPrevious);
    } else if (walkingMinutes !== undefined && total > 0) {
      result.set(stop.id, Math.max(1, Math.round((legs[index]! / total) * walkingMinutes)));
    }
  });
  return result;
}
