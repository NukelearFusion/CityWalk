import { apiRequest } from './transport';
import type { GenerateRouteRequest } from '../types/api';
import type { operations } from './generated';

export { ApiError, apiRequest, isUsingMockData, setAccessToken } from './transport';

export async function fetchCities() {
  return (await apiRequest('get', '/cities', {})).data;
}

export async function fetchCategories() {
  return (await apiRequest('get', '/categories', {})).data;
}

export type RoutesQuery = NonNullable<operations['listRoutes']['parameters']['query']>;

export async function fetchRoutes(query: RoutesQuery = {}) {
  return (await apiRequest('get', '/routes', { parameters: { query } })).data;
}

export async function fetchRoute(routeId: string) {
  return (await apiRequest('get', '/routes/{routeId}', {
    parameters: { path: { routeId } },
  })).data;
}

export async function fetchPlace(placeId: string) {
  return (await apiRequest('get', '/places/{placeId}', {
    parameters: { path: { placeId } },
  })).data;
}

export async function generateRoute(body: GenerateRouteRequest) {
  return (await apiRequest('post', '/route-generator', { body })).data;
}
