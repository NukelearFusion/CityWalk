import {
  AI_CATEGORY_IDS,
  STOP_CATEGORIES,
  type AiCategoryId,
  type GeneratedRouteDto,
  type StopCategory,
} from '@citywalk/shared';
import type { Place } from '../planner/plan.js';
import type { AiWalk } from './assistant.js';

/** `SIGHTSEEING` → `sightseeing`: the database and the client name categories differently. */
export function toCategoryId(category: StopCategory): AiCategoryId {
  return AI_CATEGORY_IDS[STOP_CATEGORIES.indexOf(category)]!;
}

export function toStopCategory(id: AiCategoryId): StopCategory {
  return STOP_CATEGORIES[AI_CATEGORY_IDS.indexOf(id)]!;
}

/**
 * A walk from Tryb AI in the shape the client renders every generated route
 * in, so the AI page reuses the ordinary route screens.
 *
 * The line joins the stops directly: the main API has no pedestrian router
 * yet, so distance and walking time are straight-line estimates too.
 */
export function toGeneratedRoute(
  city: { id: string; name: string },
  walk: AiWalk<Place & { imageUrl?: string | null }>,
  title: string,
): GeneratedRouteDto {
  const { stats } = walk.plan;
  const used = new Set(walk.places.map((place) => place.category));

  return {
    city: { id: city.id, name: city.name },
    title,
    categoryIds: STOP_CATEGORIES.filter((category) => used.has(category)).map(toCategoryId),
    statistics: {
      distanceMeters: stats.distanceMeters,
      walkingDurationMinutes: stats.walkingDurationMinutes,
      visitDurationMinutes: stats.visitDurationMinutes,
      totalDurationMinutes: stats.walkingDurationMinutes + stats.visitDurationMinutes,
      estimatedCostPln: stats.costPln,
      stopCount: stats.stopCount,
    },
    stops: walk.places.map((place, index) => ({
      position: index + 1,
      place: {
        id: place.id,
        cityId: city.id,
        name: place.name,
        // The contract does not allow empty strings here.
        description: place.description.trim() || place.name,
        address: place.address.trim() || city.name,
        latitude: place.latitude,
        longitude: place.longitude,
        categoryIds: [toCategoryId(place.category)],
        visitDurationMinutes: place.visitMinutes,
        estimatedCostPln: place.costPln,
        imageUrl: place.imageUrl ?? null,
      },
    })),
    geometry: {
      type: 'LineString',
      coordinates: walk.places.map((place) => [place.longitude, place.latitude]),
    },
  };
}
