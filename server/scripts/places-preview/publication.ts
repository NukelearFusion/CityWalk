import { Prisma } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { ApiError, type Issue } from './contracts.js';
import { placeList, readRoute, type CanonicalRoute } from './route-model.js';
import { routingFingerprint, validSnapshot } from './routing-state.js';
import type { WalkingProvider } from './walking.js';

export function assertReady(route: CanonicalRoute) {
  const issues: Issue[] = [];
  for (const [path, value] of [
    ['title', route.name],
    ['shortDescription', route.summary],
    ['description', route.description],
  ])
    if (!value?.trim()) issues.push({ path: path!, message: 'Required for publication' });
  if (
    route.stops.length < 2 ||
    route.stops.length > 50 ||
    new Set(route.stops.map((s) => s.placeId)).size !== route.stops.length
  )
    issues.push({ path: 'placeIds', message: 'Requires 2 to 50 distinct Places' });
  route.stops.forEach((s, i) => {
    if (
      !s.place ||
      s.place.cityId !== route.cityId ||
      !s.place.isAvailable ||
      !s.place.name.trim() ||
      !s.place.description.trim() ||
      !s.place.address.trim() ||
      !s.place.categoryIds.length
    )
      issues.push({
        path: `placeIds.${i}`,
        message: 'Requires an available complete Place in the same city',
      });
  });
  if (issues.length)
    throw new ApiError(422, 'ROUTE_NOT_READY', 'Route is not ready for publication', issues);
}
type Transaction = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>;
export async function publishRoute(id: string, transact: Transaction, provider: WalkingProvider) {
  const initial = await transact((tx) => readRoute(tx, id));
  if (initial.status === 'PUBLISHED') return initial;
  assertReady(initial);
  const fingerprint = routingFingerprint(initial);
  // The external request must never hold database locks or repeat on transaction retry.
  const calculation = validSnapshot(initial) ?? {
    ...(await provider(placeList(initial))),
    fingerprint,
  };
  return transact(async (tx) => {
    const ids = initial.stops.map((s) => s.placeId!).sort();
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM places WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
    );
    await tx.$queryRaw`SELECT id FROM routes WHERE id=${id} FOR UPDATE`;
    const current = await readRoute(tx, id);
    if (current.status === 'PUBLISHED') return current;
    assertReady(current);
    if (routingFingerprint(current) !== fingerprint)
      throw new ApiError(409, 'ROUTE_CHANGED', 'Route changed during walking calculation; retry');
    const s = calculation.statistics;
    return tx.route.update({
      where: { id },
      data: {
        walkingSnapshot: calculation,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        distanceMeters: s.distanceMeters,
        durationMinutes: s.totalDurationMinutes,
        costPln: s.estimatedCostPln,
        stopCount: s.stopCount,
      },
      include: {
        city: { select: { id: true, name: true } },
        stops: { orderBy: { position: 'asc' }, include: { place: true } },
      },
    });
  });
}
