import type { StopCategory } from './itinerary';

/**
 * Legacy frontend presentation model, adapted from generated transport types.
 * These fields are not API request/response interfaces.
 */

export const ROUTE_CATEGORIES = [
  'HISTORICAL',
  'NATURE',
  'ARCHITECTURE',
  'CULTURE',
  'FOOD',
] as const;

export type RouteCategory = (typeof ROUTE_CATEGORIES)[number];

/**
 * What a traveller can ask the planner for. `MIXED` is a request, not a kind of
 * place: it stands for "a blend of everything".
 */
export const INTERESTS = ['SIGHTSEEING', 'FOOD', 'ENTERTAINMENT', 'NATURE', 'MIXED'] as const;

export type Interest = (typeof INTERESTS)[number];

export type RouteStatus = 'DRAFT' | 'PUBLISHED';

export interface City {
  id: string;
  slug: string;
  name: string;
  country: string;
  description: string;
  coverImageUrl: string | null;
  centerLatitude: number;
  centerLongitude: number;
  defaultZoom: number;
  routeCount?: number;
}

/** An ordered point of interest along a route. */
export interface RouteStop {
  id: string;
  position: number;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  imageUrl: string | null;
  /** Planner metadata; absent from an API that predates it. */
  category?: StopCategory;
  address?: string;
  visitMinutes?: number;
  costPln?: number;
}

/** Statistics derived from the stop sequence. */
export interface RouteStats {
  distanceMeters: number;
  durationMinutes: number;
  stopCount: number;
  /** Sum of the stops' per-person costs, in złoty. */
  costPln?: number;
}

export interface RouteSummary {
  id: string;
  slug: string;
  name: string;
  summary: string;
  category: RouteCategory;
  status: RouteStatus;
  coverImageUrl: string | null;
  city: Pick<City, 'id' | 'slug' | 'name'>;
  stats: RouteStats;
  publishedAt: string | null;
}
