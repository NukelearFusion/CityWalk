import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { CanonicalRoute } from './route-model.js';
const nonnegative = z.number().int().nonnegative();
export const snapshotSchema = z.object({
  fingerprint: z.string(),
  source: z.literal('openrouteservice'),
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z
      .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
      .min(2),
  }),
  statistics: z.object({
    distanceMeters: nonnegative,
    walkingDurationMinutes: nonnegative,
    visitDurationMinutes: nonnegative,
    totalDurationMinutes: nonnegative,
    estimatedCostPln: nonnegative,
    stopCount: nonnegative,
  }),
});
export function routingFingerprint(route: CanonicalRoute) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        route.cityId,
        route.stops.map((s) => [
          s.placeId,
          s.position,
          s.place?.latitude,
          s.place?.longitude,
          s.place?.visitDurationMinutes,
          s.place?.estimatedCostPln,
          s.place?.isAvailable,
        ]),
      ]),
    )
    .digest('hex');
}
export function validSnapshot(route: CanonicalRoute) {
  const parsed = snapshotSchema.safeParse(route.walkingSnapshot);
  if (!parsed.success || parsed.data.fingerprint !== routingFingerprint(route)) return null;
  const s = parsed.data.statistics;
  if (
    s.totalDurationMinutes !== s.walkingDurationMinutes + s.visitDurationMinutes ||
    s.stopCount !== route.stops.length ||
    s.visitDurationMinutes !==
      route.stops.reduce((n, stop) => n + (stop.place?.visitDurationMinutes ?? 0), 0) ||
    s.estimatedCostPln !==
      route.stops.reduce((n, stop) => n + (stop.place?.estimatedCostPln ?? 0), 0)
  )
    return null;
  return parsed.data;
}
