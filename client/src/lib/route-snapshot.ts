import type { CuratedRoute, GeneratedRoute } from '../types/api';
import { CATEGORY_IDS } from './generator';
import { prepareRouteMap } from './map';

export type ViewableRoute = GeneratedRoute | CuratedRoute;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const categories = (value: unknown) => Array.isArray(value) && value.length > 0 && value.length <= 4 &&
  new Set(value).size === value.length && value.every((id) => CATEGORY_IDS.includes(id));

/** Guard local data before the viewer accesses nested API fields. */
export function isViewableRoute(value: unknown): value is ViewableRoute {
  if (!object(value) || !text(value.title) || !object(value.city) || !text(value.city.id) || !text(value.city.name) ||
    !categories(value.categoryIds) || !object(value.statistics) || !Array.isArray(value.stops) || value.stops.length < 2) return false;
  if ('id' in value && (!text(value.id) || typeof value.shortDescription !== 'string' || typeof value.description !== 'string' ||
    (value.imageUrl !== null && typeof value.imageUrl !== 'string'))) return false;
  const stats = value.statistics;
  if (!['distanceMeters', 'walkingDurationMinutes', 'visitDurationMinutes', 'totalDurationMinutes', 'estimatedCostPln', 'stopCount']
    .every((key) => typeof stats[key] === 'number' && Number.isFinite(stats[key]) && stats[key] >= 0) || stats.stopCount !== value.stops.length) return false;
  if (!value.stops.every((stop) => object(stop) && object(stop.place) && text(stop.place.id) &&
    stop.place.cityId === (value.city as Record<string, unknown>).id && text(stop.place.name) &&
    typeof stop.place.description === 'string' && typeof stop.place.address === 'string' && categories(stop.place.categoryIds) &&
    Number.isInteger(stop.place.visitDurationMinutes) && (stop.place.visitDurationMinutes as number) >= 0 &&
    Number.isInteger(stop.place.estimatedCostPln) && (stop.place.estimatedCostPln as number) >= 0 &&
    (stop.place.imageUrl === null || typeof stop.place.imageUrl === 'string'))) return false;
  const route = value as unknown as ViewableRoute;
  return prepareRouteMap(route.stops.map(({ position, place }) => ({ ...place, position })), route.geometry).status === 'ready';
}

export function routeIdentity(route: ViewableRoute): string {
  // Stable across JSON object-key order; distinguish changed geometry, costs and Place data.
  return JSON.stringify(route, (_key, value) => object(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
}
