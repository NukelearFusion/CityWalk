/** City presentation fields used by the existing discovery screens. */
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
