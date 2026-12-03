import { config } from 'dotenv';
import { resolve } from 'node:path';
import type { Prisma } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { connectPreviewDatabase, serverRoot } from './database.js';
import { replaceMembership, routeDto, routeInclude } from './route-model.js';
import { publishRoute } from './publication.js';
import { openRouteService } from './walking.js';

config({ path: resolve(serverRoot, '.env.places-preview'), quiet: true });
if (process.argv.slice(2).some((arg) => arg !== '--remove'))
  throw new Error('Only --remove is supported');
const { prisma: db, database } = connectPreviewDatabase();
const routeId = 'preview_demo_walk_v1';
const placeIds = ['preview_demo_walk_place_1', 'preview_demo_walk_place_2'];
const marker = 'Technical integration demo only; not a reviewed tourist recommendation.';
const transact = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
  db.$transaction(fn, { isolationLevel: 'Serializable' });
try {
  const existing = await db.route.findUnique({ where: { id: routeId } });
  if (existing && existing.description !== marker)
    throw new Error('Demo ID already belongs to another route');
  if (process.argv.includes('--remove')) {
    await transact(async (tx) => {
      if (existing) await tx.route.delete({ where: { id: routeId } });
      // Restrict foreign key preserves any unexpected other route's membership.
      await tx.place.deleteMany({ where: { id: { in: placeIds }, description: marker } });
    });
    console.warn('Removed only the technical demo from ' + database);
  } else {
    if (!process.env.ORS_API_KEY?.trim())
      throw new Error('Configure ORS_API_KEY in server/.env.places-preview');
    if (!existing) {
      const source = await db.route.findFirst({
        where: { name: 'Dzielnica Cesarska' },
        include: routeInclude,
      });
      const originals = source?.stops.slice(0, 2).map((s) => s.place);
      if (!source || !originals || originals.length !== 2 || originals.some((p) => !p))
        throw new Error('Demo requires the copied Dzielnica Cesarska route with two linked Places');
      await transact(async (tx) => {
        for (const [index, original] of originals.entries()) {
          const p = original!;
          await tx.place.create({
            data: {
              id: placeIds[index],
              cityId: source.cityId,
              name: '[DEMO] ' + p.name,
              description: marker,
              address: p.address.trim() || 'Poznań — technical test point',
              latitude: p.latitude,
              longitude: p.longitude,
              categoryIds: ['sightseeing'],
              visitDurationMinutes: 10,
              estimatedCostPln: 0,
              isAvailable: true,
            },
          });
        }
        await tx.route.create({
          data: {
            id: routeId,
            slug: routeId,
            cityId: source.cityId,
            name: '[DEMO] Spacer testowy — Poznań',
            summary: 'Techniczny test aplikacji, nie rekomendacja turystyczna.',
            description: marker,
            category: 'HISTORICAL',
          },
        });
        await replaceMembership(tx, routeId, placeIds);
      });
    }
    const result = await publishRoute(routeId, transact, openRouteService(process.env.ORS_API_KEY));
    console.warn(
      JSON.stringify(
        {
          database,
          routeId,
          title: result.name,
          statistics: routeDto(result).statistics,
          pathPoints: routeDto(result).geometry?.coordinates.length,
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Demo setup failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
