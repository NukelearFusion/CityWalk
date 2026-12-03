import { validSnapshot } from './routing-state.js';
import { estimateRouteTiming, pathLength } from '@citywalk/shared';
import { Prisma } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { ApiError, dto, ids } from './contracts.js';

export const routeInclude = {
  city: { select: { id: true, name: true } },
  stops: { orderBy: { position: 'asc' }, include: { place: true } },
} as const;
export type CanonicalRoute = Prisma.RouteGetPayload<{ include: typeof routeInclude }>;
export async function readRoute(tx: Prisma.TransactionClient, id: string) {
  const route = await tx.route.findUnique({ where: { id }, include: routeInclude });
  if (!route) throw new ApiError(404, 'NOT_FOUND', 'Route not found');
  return route;
}
export function placeList(route: CanonicalRoute) {
  return route.stops.map((stop) => {
    if (!stop.place)
      throw new ApiError(
        503,
        'SERVICE_UNAVAILABLE',
        'Route has unlinked legacy stops; complete migration first',
      );
    return stop.place;
  });
}
export function routeDto(route: CanonicalRoute) {
  const places = placeList(route);
  const snapshot = validSnapshot(route);
  return {
    id: route.id,
    city: route.city,
    title: route.name,
    shortDescription: route.summary,
    imageUrl: route.coverImageUrl,
    categoryIds: ids.filter((category) =>
      places.some((place) => place.categoryIds.includes(category)),
    ),
    statistics: snapshot?.statistics ?? null,
    geometry: snapshot?.geometry ?? null,
    status: route.status === 'PUBLISHED' ? 'published' : 'draft',
    description: route.description,
    stops: route.stops.map((stop, index) => ({
      position: stop.position,
      place: dto(places[index]!),
    })),
  };
}
export type RouteDto = ReturnType<typeof routeDto>;
export function estimates(route: CanonicalRoute) {
  const places = placeList(route);
  const timing = estimateRouteTiming(
    places.map((place) => ({ ...place, visitMinutes: place.visitDurationMinutes })),
  );
  return {
    source: 'straight_line_estimate' as const,
    distanceMeters: pathLength(places),
    ...timing,
    estimatedCostPln: places.reduce((sum, place) => sum + place.estimatedCostPln, 0),
    stopCount: places.length,
  };
}
export async function invalidateRouteStats(tx: Prisma.TransactionClient, routeIds: string[]) {
  for (const id of [...routeIds].sort()) {
    const route = await readRoute(tx, id);
    const places = placeList(route);
    await tx.route.update({
      where: { id },
      data: {
        walkingSnapshot: Prisma.DbNull,
        distanceMeters: 0,
        durationMinutes: 0,
        stopCount: places.length,
        costPln: places.reduce((sum, p) => sum + p.estimatedCostPln, 0),
      },
    });
  }
}

/** Lock Places before Route, matching Place editing/deletion lock order. */
export async function replaceMembership(
  tx: Prisma.TransactionClient,
  id: string,
  placeIds: string[],
) {
  const initial = await readRoute(tx, id);
  const lockIds = [
    ...new Set([...initial.stops.flatMap((s) => (s.placeId ? [s.placeId] : [])), ...placeIds]),
  ].sort();
  if (lockIds.length)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM places WHERE id IN (${Prisma.join(lockIds)}) ORDER BY id FOR UPDATE`,
    );
  await tx.$queryRaw`SELECT id FROM routes WHERE id=${id} FOR UPDATE`;
  const route = await readRoute(tx, id);
  if (route.status === 'PUBLISHED')
    throw new ApiError(409, 'ROUTE_PUBLISHED', 'Unpublish the route first');
  const places = await tx.place.findMany({ where: { id: { in: placeIds } } });
  const byId = new Map(places.map((p) => [p.id, p]));
  const missing = placeIds.flatMap((value, index) =>
    byId.has(value) ? [] : [{ path: `placeIds.${index}`, message: 'Place not found' }],
  );
  if (missing.length)
    throw new ApiError(422, 'PLACE_NOT_FOUND', 'Unknown Place reference', missing);
  const crossCity = placeIds.flatMap((value, index) =>
    byId.get(value)!.cityId === route.cityId
      ? []
      : [{ path: `placeIds.${index}`, message: 'Place belongs to a different city' }],
  );
  if (crossCity.length)
    throw new ApiError(422, 'PLACE_CITY_MISMATCH', 'Place belongs to a different city', crossCity);
  const oldIds = route.stops.map((stop) => stop.placeId);
  if (
    oldIds.length === placeIds.length &&
    oldIds.every((value, index) => value === placeIds[index])
  )
    return route;
  // Preserve membership IDs for retained Places; references in legacy saved plans stay valid.
  const retained = new Map<string, string>();
  for (const stop of route.stops)
    if (stop.placeId && !retained.has(stop.placeId)) retained.set(stop.placeId, stop.id);
  const keep = placeIds.flatMap((placeId) =>
    retained.has(placeId) ? [retained.get(placeId)!] : [],
  );
  await tx.routeStop.updateMany({ where: { routeId: id }, data: { position: { multiply: -1 } } });
  await tx.routeStop.deleteMany({ where: { routeId: id, id: { notIn: keep } } });
  const legacyCategory = {
    sightseeing: 'SIGHTSEEING',
    food: 'FOOD',
    entertainment: 'ENTERTAINMENT',
    nature: 'NATURE',
  } as const;
  for (const [index, placeId] of placeIds.entries()) {
    const place = byId.get(placeId)!;
    const first = ids.find((category) => place.categoryIds.includes(category));
    const data = {
      routeId: id,
      placeId,
      position: index + 1,
      name: place.name,
      description: place.description,
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      imageUrl: place.imageUrl,
      visitMinutes: place.visitDurationMinutes,
      costPln: place.estimatedCostPln,
      category: first ? legacyCategory[first] : ('SIGHTSEEING' as const),
    };
    const membership = retained.get(placeId);
    if (membership) await tx.routeStop.update({ where: { id: membership }, data });
    else await tx.routeStop.create({ data });
  }
  await invalidateRouteStats(tx, [id]);
  return readRoute(tx, id);
}
