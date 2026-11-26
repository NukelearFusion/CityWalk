// Temporary adapters for existing screens. Transport types live in types/api.ts.
import type { City, CategoryId, Place, GeneratedRoute } from '../types/api';
import type { City as DisplayCity, RouteStop } from '../types/domain';
import type { StopCategory } from '../types/itinerary';
import type { Plan } from '../types/plan';

// Preserve the existing Poznań URL; other opaque IDs pass through unchanged.
export const cityKey = (id: string) => id === 'city_poznan' ? 'poznan' : id;
export const cityId = (key: string) => key === 'poznan' ? 'city_poznan' : key;

export const stopCategory: Record<CategoryId, StopCategory> = {
  sightseeing: 'SIGHTSEEING', food: 'FOOD', entertainment: 'ENTERTAINMENT', nature: 'NATURE',
};

export function displayCity(city: City): DisplayCity {
  return {
    ...city, slug: cityKey(city.id), country: 'Polska', coverImageUrl: null, defaultZoom: 14,
  };
}

export function displayStop(place: Place, position: number): RouteStop {
  return {
    id: place.id, position, name: place.name, description: place.description,
    latitude: place.latitude, longitude: place.longitude, imageUrl: place.imageUrl,
    address: place.address, category: stopCategory[place.categoryIds[0]],
    visitMinutes: place.visitDurationMinutes, costPln: place.estimatedCostPln,
  };
}

export function displayPlan(
  route: GeneratedRoute,
  preferences: Pick<Plan, 'interests' | 'budgetPln' | 'maxMinutes' | 'people'>,
): Plan {
  return {
    ...preferences, title: route.title,
    city: { ...route.city, slug: cityKey(route.city.id) }, geometry: route.geometry,
    stats: {
      distanceMeters: route.statistics.distanceMeters,
      durationMinutes: route.statistics.totalDurationMinutes,
      stopCount: route.statistics.stopCount, costPln: route.statistics.estimatedCostPln,
    },
    stops: route.stops.map(({ place, position }) => ({
      ...displayStop(place, position), walkMinutesFromPrevious: null,
      matchedInterest: stopCategory[place.categoryIds[0]],
    })),
  };
}
