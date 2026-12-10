import type { GenerateRouteRequest } from '../types/api';
import { validateGenerationRequest } from './generator';
import { isViewableRoute, routeIdentity, type ViewableRoute } from './route-snapshot';
import type { RouteScope } from './route-session';

export type RouteCollection = 'history' | 'bookmarks';
interface RouteRecord { id: string; route: ViewableRoute }
interface RouteReference { id: string; routeId: string; addedAt: string; request: GenerateRouteRequest | null }
export interface RouteEntry extends Omit<RouteReference, 'routeId'> { route: ViewableRoute }
export interface RouteLibrary {
  version: 2;
  routes: RouteRecord[];
  history: RouteReference[];
  bookmarks: RouteReference[];
}
// Retained only as a read-only migration source; never delete existing guest data.
export const LEGACY_BOOKMARKS_KEY = 'trasa.saved-routes.v1';
export const routeLibraryKey = (scope: RouteScope) => `trasa.route-library.v2.${encodeURIComponent(scope)}`;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const date = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value));
const unique = (values: string[]) => new Set(values).size === values.length;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const newId = () => `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
const empty = (): RouteLibrary => ({ version: 2, routes: [], history: [], bookmarks: [] });
const validRequest = (request: unknown, route: ViewableRoute) => request === null ||
  (validateGenerationRequest(request).length === 0 && (request as GenerateRouteRequest).cityId === route.city.id);

export function createRouteEntry(route: ViewableRoute, request: GenerateRouteRequest | null = null): RouteEntry {
  if (!isViewableRoute(route) || !validRequest(request, route)) throw new Error('Invalid route snapshot.');
  return clone({ id: newId(), addedAt: new Date().toISOString(), route, request });
}

export function parseRouteLibrary(value: unknown): RouteLibrary {
  if (!object(value) || value.version !== 2 || !Array.isArray(value.routes) || !Array.isArray(value.history) || !Array.isArray(value.bookmarks) ||
    !value.routes.every((record) => object(record) && text(record.id) && isViewableRoute(record.route)) ||
    !unique(value.routes.map((record) => record.id))) throw new Error('Invalid local route library.');
  const routes = value.routes as RouteRecord[];
  for (const collection of [value.history, value.bookmarks]) {
    if (!collection.every((ref) => {
      if (!object(ref) || !text(ref.id) || !text(ref.routeId) || !date(ref.addedAt)) return false;
      const route = routes.find((record) => record.id === ref.routeId)?.route;
      return route && validRequest(ref.request, route) && (collection !== value.history || ref.request !== null);
    }) || !unique(collection.map((ref) => ref.id))) throw new Error('Invalid local route references.');
  }
  if (!unique(value.bookmarks.map((ref) => ref.routeId))) throw new Error('Duplicate bookmarks.');
  return value as unknown as RouteLibrary;
}

function recordRoute(library: RouteLibrary, route: ViewableRoute) {
  const identity = routeIdentity(route);
  let record = library.routes.find((item) => routeIdentity(item.route) === identity);
  if (!record) {
    record = { id: newId(), route };
    library.routes.push(record);
  }
  return record.id;
}

function migrateBookmarks(value: unknown): RouteLibrary {
  const library = empty();
  if (value === null) return library;
  if (!Array.isArray(value) || !value.every((item) => object(item) && text(item.id) && date(item.savedAt) &&
    isViewableRoute(item.route) && validRequest(item.request, item.route)) || !unique(value.map((item) => item.id))) {
    throw new Error('Invalid legacy bookmarks.');
  }
  for (const item of [...value].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))) {
    const routeId = recordRoute(library, item.route);
    if (!library.bookmarks.some((ref) => ref.routeId === routeId)) {
      library.bookmarks.push({ id: item.id, routeId, request: item.request, addedAt: item.savedAt });
    }
  }
  return library;
}

export function routeEntries(library: RouteLibrary, collection: RouteCollection): RouteEntry[] {
  return library[collection].map(({ routeId, ...ref }) => ({ ...ref, route: library.routes.find((record) => record.id === routeId)!.route }))
    .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
}

/** One shared snapshot table, independent references, serialized durable mutations. */
export function createRouteLibraryStore(storage: {
  read: (key: string) => Promise<unknown>;
  write: (key: string, value: RouteLibrary) => Promise<void>;
}) {
  let pending: Promise<unknown> = Promise.resolve();
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  };
  const read = async (scope: RouteScope) => {
    const value = await storage.read(routeLibraryKey(scope));
    if (value !== null) return parseRouteLibrary(value);
    const library = scope === 'guest' ? migrateBookmarks(await storage.read(LEGACY_BOOKMARKS_KEY)) : empty();
    await storage.write(routeLibraryKey(scope), library);
    return library;
  };
  const add = (scope: RouteScope, collection: RouteCollection, input: RouteEntry) => {
    if (!text(input.id) || !date(input.addedAt) || !isViewableRoute(input.route) || !validRequest(input.request, input.route) ||
      (collection === 'history' && input.request === null)) return Promise.reject(new Error('Invalid route entry.'));
    const snapshot = clone(input);
    return serial(async () => {
      const library = await read(scope);
      // History IDs identify generation events; retrying persistence is idempotent.
      if (library[collection].some((ref) => ref.id === snapshot.id)) return library;
      const routeId = recordRoute(library, snapshot.route);
      if (collection === 'bookmarks' && library.bookmarks.some((ref) => ref.routeId === routeId)) return library;
      library[collection].unshift({ id: snapshot.id, routeId, addedAt: snapshot.addedAt, request: snapshot.request });
      await storage.write(routeLibraryKey(scope), library);
      return library;
    });
  };
  return {
    list: (scope: RouteScope) => serial(() => read(scope)),
    addHistory: (scope: RouteScope, entry: RouteEntry) => add(scope, 'history', entry),
    bookmark: (scope: RouteScope, route: ViewableRoute, request: GenerateRouteRequest | null = null) => add(scope, 'bookmarks', createRouteEntry(route, request)),
    remove: (scope: RouteScope, collection: RouteCollection, id: string) => serial(async () => {
      const library = await read(scope);
      library[collection] = library[collection].filter((ref) => ref.id !== id);
      const referenced = new Set([...library.history, ...library.bookmarks].map((ref) => ref.routeId));
      library.routes = library.routes.filter((record) => referenced.has(record.id));
      await storage.write(routeLibraryKey(scope), library);
      return library;
    }),
  };
}
