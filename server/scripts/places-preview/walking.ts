import { z } from 'zod';
import { ApiError } from './contracts.js';

const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const responseSchema = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({
          type: z.literal('LineString'),
          coordinates: z.array(point).min(2).max(100000),
        }),
        properties: z.object({
          summary: z.object({
            distance: z.number().finite().nonnegative(),
            duration: z.number().finite().nonnegative(),
          }),
          segments: z.array(z.object({ duration: z.number().finite().nonnegative() })).optional(),
          way_points: z.array(z.number().int().nonnegative()).min(2),
        }),
      }),
    )
    .length(1),
});
export type WalkingPlace = {
  latitude: number;
  longitude: number;
  visitDurationMinutes: number;
  estimatedCostPln: number;
};
export type WalkingProvider = (places: WalkingPlace[]) => Promise<{
  source: 'openrouteservice';
  legDurationsMinutes?: number[];
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  statistics: {
    distanceMeters: number;
    walkingDurationMinutes: number;
    visitDurationMinutes: number;
    totalDurationMinutes: number;
    estimatedCostPln: number;
    stopCount: number;
  };
}>;

/** Fixed provider URL: credentials and coordinates never follow redirects. */
export function openRouteService(
  key: string | undefined,
  transport: typeof fetch = fetch,
): WalkingProvider {
  return async (places) => {
    if (places.length < 2 || places.length > 50)
      throw new ApiError(422, 'INVALID_ROUTE', 'Walking calculation requires 2 to 50 Places');
    if (!key?.trim())
      throw new ApiError(503, 'ROUTING_NOT_CONFIGURED', 'Walking provider is not configured');
    try {
      const response = await transport(
        'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson',
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          headers: { Authorization: key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            coordinates: places.map((p) => [p.longitude, p.latitude]),
            instructions: true,
          }),
        },
      );
      if (!response.ok) throw new Error('Provider rejected calculation');
      // Bound the response before JSON parsing, including chunked responses.
      const reader = response.body?.getReader();
      if (!reader) throw new Error('Empty provider response');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 8_000_000) throw new Error('Provider response too large');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const data = responseSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      const route = data.features[0]!;
      const waypoints = route.properties.way_points;
      const coordinates = route.geometry.coordinates;
      if (
        waypoints.length !== places.length ||
        waypoints[0] !== 0 ||
        waypoints.at(-1) !== coordinates.length - 1 ||
        waypoints.some((v, i) => v >= coordinates.length || (i > 0 && v < waypoints[i - 1]!))
      )
        throw new Error('Invalid stop ordering');
      const segments = route.properties.segments;
      if (
        segments &&
        (segments.length !== places.length - 1 ||
          Math.abs(
            segments.reduce((n, s) => n + s.duration, 0) - route.properties.summary.duration,
          ) > 2)
      )
        throw new Error('Invalid segment durations');
      const legDurationsMinutes = segments?.map((s) => Math.ceil(s.duration / 60));
      const walkingDurationMinutes = legDurationsMinutes
        ? legDurationsMinutes.reduce((n, s) => n + s, 0)
        : Math.ceil(route.properties.summary.duration / 60);
      const visitDurationMinutes = places.reduce((sum, p) => sum + p.visitDurationMinutes, 0);
      return {
        source: 'openrouteservice',
        legDurationsMinutes,
        geometry: route.geometry,
        statistics: {
          distanceMeters: Math.ceil(route.properties.summary.distance),
          walkingDurationMinutes,
          visitDurationMinutes,
          totalDurationMinutes: walkingDurationMinutes + visitDurationMinutes,
          estimatedCostPln: places.reduce((sum, p) => sum + p.estimatedCostPln, 0),
          stopCount: places.length,
        },
      };
    } catch {
      throw new ApiError(503, 'ROUTING_UNAVAILABLE', 'Walking calculation failed; try again later');
    }
  };
}
