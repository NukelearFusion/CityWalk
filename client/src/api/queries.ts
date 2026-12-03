import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ApiError, fetchCategories, fetchCities, fetchPlace, fetchRoute, fetchRoutes, generateRoute,
  type RoutesQuery,
} from './client';
import { cityId, displayCity } from './presentation';

export const queryKeys = {
  cities: () => ['api', 'cities'] as const,
  categories: () => ['api', 'categories'] as const,
  routes: (query: RoutesQuery = {}) => ['api', 'routes', 'list', query] as const,
  route: (id: string) => ['api', 'routes', 'detail', id] as const,
  place: (id: string) => ['api', 'places', id] as const,
};

export function useCities() {
  return useQuery({ queryKey: queryKeys.cities(), queryFn: fetchCities, select: (cities) => cities.map(displayCity) });
}

export function useCategories() {
  return useQuery({ queryKey: queryKeys.categories(), queryFn: fetchCategories, staleTime: 60 * 60_000 });
}

export function useCuratedRoutes(query: RoutesQuery = {}, enabled = true) {
  return useQuery({ queryKey: queryKeys.routes(query), queryFn: () => fetchRoutes(query), enabled });
}

export function useRouteDetails(routeId: string) {
  return useQuery({ queryKey: queryKeys.route(routeId), queryFn: () => fetchRoute(routeId), enabled: !!routeId });
}

export function usePlaceDetails(placeId: string) {
  return useQuery({ queryKey: queryKeys.place(placeId), queryFn: () => fetchPlace(placeId), enabled: !!placeId });
}

export function useGenerateRoute() {
  // Generation is ephemeral: it neither persists a route nor changes any GET resource.
  // Keep the result in mutation state; no list invalidation or permanent route key.
  return useMutation({ mutationFn: generateRoute, retry: false });
}

// Compatibility hooks for the existing presentation model and URL parameters.
export function useCity(key: string) {
  return useQuery({
    queryKey: queryKeys.cities(), queryFn: fetchCities, enabled: !!key,
    select: (cities) => {
      const city = cities.find((item) => item.id === cityId(key));
      if (!city) throw new ApiError(404, 'City not found.', 'NOT_FOUND');
      return displayCity(city);
    },
  });
}
