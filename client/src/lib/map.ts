import type { MapPoint } from '../components/map/types';
import type { CuratedRoute } from '../types/api';

export type MapStatus = 'loading' | 'missing-geometry' | 'invalid-coordinates' |
  'missing-token' | 'invalid-token' | 'sdk-unavailable' | 'load-error';
export type PreparedRouteMap = {
  status: 'ready';
  geometry: CuratedRoute['geometry'];
  points: MapPoint[];
  bounds: { ne: [number, number]; sw: [number, number] };
} | { status: 'missing-geometry' | 'invalid-coordinates' };

function validCoordinate(longitude: unknown, latitude: unknown): boolean {
  return typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180 &&
    typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90;
}

/** Validate before either SDK sees coordinates. Bounds only frame the supplied data. */
export function prepareRouteMap(points: MapPoint[], geometry: CuratedRoute['geometry'] | undefined): PreparedRouteMap {
  if (!geometry) return { status: 'missing-geometry' };
  if (geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2 ||
    geometry.coordinates.some((point) => !Array.isArray(point) || point.length !== 2 || !validCoordinate(point[0], point[1])) ||
    !Array.isArray(points) || points.length > 50 || points.some((point) => !point || !validCoordinate(point.longitude, point.latitude) ||
      !Number.isInteger(point.position) || point.position < 1 || point.position > 50 || typeof point.id !== 'string' || !point.id) ||
    new Set(points.map((point) => point.id)).size !== points.length ||
    new Set(points.map((point) => point.position)).size !== points.length) {
    return { status: 'invalid-coordinates' };
  }
  const coordinates = [...geometry.coordinates, ...points.map((point) => [point.longitude, point.latitude])];
  let west = 180, east = -180, south = 90, north = -90;
  for (const [longitude, latitude] of coordinates) {
    west = Math.min(west, longitude); east = Math.max(east, longitude);
    south = Math.min(south, latitude); north = Math.max(north, latitude);
  }
  // Avoid a zero-sized camera viewport for a valid stationary/zero-distance route.
  if (west === east) { west = Math.max(-180, west - 0.0001); east = Math.min(180, east + 0.0001); }
  if (south === north) { south = Math.max(-90, south - 0.0001); north = Math.min(90, north + 0.0001); }
  return {
    status: 'ready', geometry, points: [...points].sort((a, b) => a.position - b.position),
    bounds: { ne: [east, north], sw: [west, south] },
  };
}

/** Syntax check only; revoked tokens and missing scopes are reported by the SDK. */
export function mapboxTokenStatus(token: string | undefined): 'missing-token' | 'invalid-token' | null {
  if (!token?.trim()) return 'missing-token';
  return /^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token.trim()) ? null : 'invalid-token';
}

export function mapLoadingFailure(payload: unknown): 'invalid-token' | 'load-error' {
  const error = typeof payload === 'object' && payload !== null && 'error' in payload ? payload.error : payload;
  return typeof error === 'string' && /\b(401|403)\b|unauthori[sz]ed|forbidden|(?:invalid|expired|revoked).*(?:token|credential)/i.test(error)
    ? 'invalid-token' : 'load-error';
}

type Coordinate = [number, number];

/**
 * Splits the path where it passes the stop the traveller is heading to: the
 * part already walked and the part still ahead. Both include the split point,
 * so the two lines meet. Without a current stop, everything is ahead.
 */
export function splitPath(
  coordinates: readonly Coordinate[],
  current: { latitude: number; longitude: number } | undefined,
): { walked: Coordinate[]; ahead: Coordinate[] } {
  if (!current || coordinates.length < 2) return { walked: [], ahead: [...coordinates] };
  let nearest = 0;
  let best = Infinity;
  coordinates.forEach(([longitude, latitude], index) => {
    const distance = (longitude - current.longitude) ** 2 + (latitude - current.latitude) ** 2;
    if (distance < best) {
      best = distance;
      nearest = index;
    }
  });
  return { walked: coordinates.slice(0, nearest + 1), ahead: coordinates.slice(nearest) };
}

/** Only colours from the design tokens reach marker HTML; anything else is ink. */
export function safeColor(color: string | undefined, fallback: string): string {
  return color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : fallback;
}
