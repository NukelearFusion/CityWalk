import type { CategoryId, CuratedRoute, CuratedRouteSummary, GeneratedRoute, Place } from '../types/api';
import type { Itinerary, ItineraryStop } from '../types/itinerary';

export const routeHref = (routeId: string) => `/route/${encodeURIComponent(routeId)}` as const;
export const placeHref = (placeId: string) => `/place/${encodeURIComponent(placeId)}` as const;

/** Existing Explore controls filter the complete API collection locally. */
export function filterCuratedRoutes(routes: CuratedRouteSummary[], filters: {
  term?: string;
  categoryId?: CategoryId;
  maxMinutes?: number;
  maxDistanceMeters?: number;
}): CuratedRouteSummary[] {
  const normalise = (value: string) => value.toLocaleLowerCase('pl').normalize('NFD')
    .replace(/\p{Diacritic}/gu, '').replace(/ł/g, 'l');
  const term = normalise(filters.term?.trim() ?? '');
  return routes.filter((route) =>
    (!term || normalise(`${route.title} ${route.shortDescription} ${route.city.name}`).includes(term)) &&
    (!filters.categoryId || route.categoryIds.includes(filters.categoryId)) &&
    (filters.maxMinutes === undefined || route.statistics.totalDurationMinutes <= filters.maxMinutes) &&
    (filters.maxDistanceMeters === undefined || route.statistics.distanceMeters <= filters.maxDistanceMeters));
}

/** Shared viewer data comes entirely from the route's embedded Places. */
export function itineraryFromRoute(route: CuratedRoute): Itinerary {
  return routeItinerary(route, routeHref(route.id));
}

export function itineraryFromGeneratedRoute(route: GeneratedRoute): Itinerary {
  return routeItinerary(route, '/plan/route');
}

function routeItinerary(route: GeneratedRoute, backHref: string): Itinerary {
  return {
    backHref, title: route.title, cityName: route.city.name,
    geometry: route.geometry, categoryIds: route.categoryIds,
    stops: [...route.stops].sort((a, b) => a.position - b.position).map(({ position, place }) => stopFromPlace(place, position)),
  };
}

export function stopFromPlace(place: Place, position: number): ItineraryStop {
  return {
    id: place.id, position, name: place.name, description: place.description,
    latitude: place.latitude, longitude: place.longitude, address: place.address,
    categoryIds: place.categoryIds, imageUrl: place.imageUrl,
    visitMinutes: place.visitDurationMinutes, costPln: place.estimatedCostPln,
  };
}
