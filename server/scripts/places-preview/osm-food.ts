import { z } from 'zod';
import type {
  PrismaClient,
  Prisma,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
export const attribution = {
  text: '© OpenStreetMap contributors',
  url: 'https://www.openstreetmap.org/copyright',
  license: 'ODbL-1.0',
};
export const endpoint = 'https://overpass.private.coffee/api/interpreter';
export const query = `[out:json][timeout:35];
area["ISO3166-1"="PL"]["admin_level"="2"]->.pl;
rel(area.pl)["boundary"="administrative"]["admin_level"="8"]["name"="Poznań"]->.boundary;
.boundary map_to_area->.city;
.boundary out tags;
nwr(area.city)["amenity"~"^(cafe|restaurant)$"]["name"];
out center tags;`;
const coordinate = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
const element = z.object({
  type: z.enum(['node', 'way', 'relation']),
  id: z.number().int().positive().safe(),
  tags: z.record(z.string().max(5000)),
  lat: z.number().optional(),
  lon: z.number().optional(),
  center: coordinate.optional(),
});
const payload = z.object({
  elements: z.array(element).max(10000),
  remark: z.string().optional(),
  osm3s: z.object({ timestamp_osm_base: z.string() }).optional(),
});
export function normalizeFood(
  value: unknown,
  scope: 'administrative' | 'centre' = 'administrative',
) {
  const data = payload.parse(value);
  if (data.remark) throw new Error('Overpass returned an incomplete result');
  const boundaries = data.elements.filter(
    (e) =>
      e.type === 'relation' &&
      e.tags.boundary === 'administrative' &&
      e.tags.admin_level === '8' &&
      e.tags.name === 'Poznań',
  );
  if (scope === 'administrative' && boundaries.length !== 1)
    throw new Error('Exactly one Poznań administrative boundary is required');
  const seen = new Set<string>();
  return data.elements.flatMap((e) => {
    const amenity = e.tags.amenity;
    if (!['cafe', 'restaurant'].includes(amenity ?? '') || !e.tags.name?.trim()) return [];
    const point = coordinate.safeParse(e.type === 'node' ? { lat: e.lat, lon: e.lon } : e.center);
    if (!point.success) return [];
    // Broad sanity check, not a substitute for the administrative-area Overpass query.
    if (
      point.data.lat < 52.2 ||
      point.data.lat > 52.6 ||
      point.data.lon < 16.7 ||
      point.data.lon > 17.2
    )
      throw new Error('Point outside Poznań sanity bounds');
    if (
      scope === 'centre' &&
      (e.type !== 'node' ||
        point.data.lat < 52.405 ||
        point.data.lat > 52.411 ||
        point.data.lon < 16.928 ||
        point.data.lon > 16.938)
    )
      throw new Error('Point outside fixed centre bounds');
    const identity = e.type + '/' + e.id;
    if (seen.has(identity)) throw new Error('Duplicate OSM identity');
    seen.add(identity);
    const t = e.tags;
    const address = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
    return [
      {
        identity,
        name: t.name!.trim(),
        latitude: point.data.lat,
        longitude: point.data.lon,
        address: [address, t['addr:postcode'], t['addr:city']].filter(Boolean).join(', '),
        details: {
          sourceUrl: 'https://www.openstreetmap.org/' + identity,
          sourceName: t.name!,
          sourceAddress: [address, t['addr:postcode'], t['addr:city']].filter(Boolean).join(', '),
          location: { latitude: point.data.lat, longitude: point.data.lon },
          attribution,
          amenity,
          cuisine: t.cuisine ?? null,
          openingHours: t.opening_hours ?? null,
          coordinateKind: e.type === 'node' ? 'node' : 'geometry_center',
          coverage:
            scope === 'centre'
              ? 'Poznań centre only: 16.928,52.405,16.938,52.411'
              : 'Poznań administrative area',
          sourceTimestamp: data.osm3s?.timestamp_osm_base ?? null,
          budgetStatus: 'unknown',
          visitDurationStatus: 'unknown',
          reviewRequired: true,
        },
      },
    ];
  });
}
export async function fetchFood(transport: typeof fetch = fetch) {
  const response = await transport(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'CityWalk-local-food-import/1.0',
    },
    body: new URLSearchParams({ data: query }).toString(),
  });
  if (!response.ok) throw new Error('OSM provider HTTP ' + response.status);
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty provider response');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 10_000_000) throw new Error('OSM response too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new Error('OSM provider returned non-JSON; no data imported');
  }
}
export async function importFood(
  db: PrismaClient,
  raw: unknown,
  scope: 'administrative' | 'centre' = 'administrative',
) {
  const rows = normalizeFood(raw, scope); // Validate everything before any DB mutation.
  return db.$transaction(
    async (tx) => {
      const city = await tx.city.findFirst({ where: { name: 'Poznań' } });
      if (!city) throw new Error('Preview Poznań city not found');
      let created = 0,
        refreshed = 0;
      for (const row of rows) {
        let place = await tx.place.findUnique({
          where: {
            provider_providerPlaceId: { provider: 'openstreetmap', providerPlaceId: row.identity },
          },
        });
        if (place && place.cityId !== city.id)
          throw new Error('OSM identity belongs to another city');
        if (!place) {
          place = await tx.place.create({
            data: {
              cityId: city.id,
              name: row.name,
              address: row.address,
              description: 'Dane OpenStreetMap — wymagają weryfikacji. ' + attribution.text,
              latitude: row.latitude,
              longitude: row.longitude,
              categoryIds: ['food'],
              isAvailable: false,
              estimatedCostPln: 0,
              visitDurationMinutes: 0,
              provider: 'openstreetmap',
              providerPlaceId: row.identity,
            },
          });
          created++;
        } else refreshed++;
        const previousSource = await tx.osmPlaceSource.findUnique({ where: { placeId: place.id } });
        const previousDetails = previousSource?.details as Prisma.JsonObject | undefined;
        const details = previousDetails?.review
          ? {
              ...row.details,
              review: previousDetails.review,
              budgetStatus: previousDetails.budgetStatus,
              visitDurationStatus: previousDetails.visitDurationStatus,
              reviewRequired: previousDetails.reviewRequired,
              planningFoodRole: previousDetails.planningFoodRole,
              openingSchedule: previousDetails.openingSchedule,
              openingScheduleReview: previousDetails.openingScheduleReview,
              planningReview: previousDetails.planningReview,
            }
          : row.details;
        await tx.osmPlaceSource.upsert({
          where: { placeId: place.id },
          create: { placeId: place.id, providerPlaceId: row.identity, details: details },
          update: { details: details, fetchedAt: new Date() },
        });
      }
      return {
        fetched: rows.length,
        created,
        refreshed,
        availableAutomatically: false,
        attribution,
      };
    },
    { timeout: 60000 },
  );
}
