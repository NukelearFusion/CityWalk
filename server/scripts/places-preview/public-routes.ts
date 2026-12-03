import { assertReady } from './publication.js';
import { ApiError } from './contracts.js';
import { routeDto, type CanonicalRoute } from './route-model.js';
import { validSnapshot } from './routing-state.js';

/** Share visibility rules between list and detail; malformed legacy routes stay private. */
export function isPublicRoute(route: CanonicalRoute) {
  if (route.status !== 'PUBLISHED' || !validSnapshot(route)) return false;
  try {
    assertReady(route);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'ROUTE_NOT_READY') return false;
    throw error;
  }
}
export function publicSummary(route: CanonicalRoute) {
  const { id, city, title, shortDescription, imageUrl, categoryIds, statistics } = routeDto(route);
  return { id, city, title, shortDescription, imageUrl, categoryIds, statistics };
}
