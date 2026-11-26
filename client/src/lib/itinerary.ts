import type { TileTone } from '@/theme';
import type { Itinerary, ItineraryStop, StopCategory } from '@/types/itinerary';
import { categoryTone, routeTone } from './tone';

export { itineraryFromRoute } from './browse';

const STOP_TONE: Record<StopCategory, TileTone> = {
  SIGHTSEEING: 'sage',
  FOOD: 'blush',
  ENTERTAINMENT: 'stone',
  NATURE: 'mint',
};

/** Tile colour of a stop: its own category if known, else the route's theme. */
export function stopTone(stop: ItineraryStop, itinerary: Itinerary): TileTone {
  if (stop.categoryIds?.length) return categoryTone(stop.categoryIds[0]);
  if (stop.category) return STOP_TONE[stop.category];
  return itinerary.routeCategory ? routeTone(itinerary.routeCategory) : 'sand';
}
