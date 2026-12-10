import type { CuratedRoute, Place } from './api';

/**
 * One stop as the map, stop and itinerary screens show it.
 *
 * Ready-made routes and planned routes both become this shape, so the screens
 * never care where a route came from. Fields a source cannot provide stay
 * undefined and the screens simply leave them out.
 */
export interface ItineraryStop {
  categoryIds?: Place['categoryIds'];
  imageUrl?: Place['imageUrl'];
  id: string;
  position: number;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  address?: string;
  visitMinutes?: number;
  /** Per-person cost in złoty; 0 means free. */
  costPln?: number;
}

export interface Itinerary {
  categoryIds?: CuratedRoute['categoryIds'];
  geometry?: CuratedRoute['geometry'];
  /** Path of the route screen the map and stop screens return to. */
  backHref: string;
  title: string;
  cityName: string;
  stops: ItineraryStop[];
}
