import type { CuratedRoute, GeneratedRoute, GenerateRouteRequest } from '../types/api';
import { CATEGORY_IDS, validateGenerationRequest } from './generator';
import { prepareRouteMap } from './map';

export type ViewableRoute = GeneratedRoute | CuratedRoute;
/** Device-local, complete API snapshot. Never sent to a backend endpoint. */
export interface SavedRoute {
  id: string;
  savedAt: string;
  route: ViewableRoute;
  request: GenerateRouteRequest | null;
}
export const SAVED_ROUTES_KEY = 'trasa.saved-routes.v1';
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

export function parseSavedRoutes(value: unknown): SavedRoute[] {
  if (value === null) return [];
  if (!Array.isArray(value) || !value.every((item) => object(item) && text(item.id) && text(item.savedAt) &&
    Number.isFinite(Date.parse(item.savedAt)) && isViewableRoute(item.route) &&
    (item.request === null || (validateGenerationRequest(item.request).length === 0 &&
      (item.request as GenerateRouteRequest).cityId === item.route.city.id))) ||
    new Set(value.map((item) => item.id)).size !== value.length) throw new Error('Invalid saved route collection.');
  return value;
}

/** Serialize read/modify/write operations so double taps cannot duplicate or lose routes. */
export function createSavedRouteStore(storage: {
  read: () => Promise<unknown>;
  write: (routes: SavedRoute[]) => Promise<void>;
}) {
  let pending: Promise<unknown> = Promise.resolve();
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  };
  const read = async () => parseSavedRoutes(await storage.read());
  return {
    list: () => serial(read),
    save: (route: ViewableRoute, request: GenerateRouteRequest | null = null) => {
      if (!isViewableRoute(route) || (request !== null && (validateGenerationRequest(request).length > 0 || request.cityId !== route.city.id))) {
        return Promise.reject(new Error('Invalid route snapshot.'));
      }
      const snapshot = JSON.parse(JSON.stringify({ route, request })) as Pick<SavedRoute, 'route' | 'request'>;
      return serial(async () => {
        const routes = await read();
        const identity = routeIdentity(snapshot.route);
        const existing = routes.find((item) => routeIdentity(item.route) === identity);
        if (existing) return { saved: existing, routes };
        let id: string;
        do { id = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`; } while (routes.some((item) => item.id === id));
        const saved: SavedRoute = { id, savedAt: new Date().toISOString(), ...snapshot };
        const next = [saved, ...routes];
        await storage.write(next);
        return { saved, routes: next };
      });
    },
    remove: (id: string) => serial(async () => {
      const routes = (await read()).filter((route) => route.id !== id);
      await storage.write(routes);
      return routes;
    }),
  };
}
