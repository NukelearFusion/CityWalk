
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
