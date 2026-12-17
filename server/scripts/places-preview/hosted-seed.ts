import process from 'node:process';
import console from 'node:console';
import {
  PrismaClient,
  type Prisma,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { replaceMembership, routeDto } from './route-model.js';
import { publishRoute } from './publication.js';
import { openRouteService } from './walking.js';

/**
 * Hosted seed: exactly the walk from demo.ts, nothing else. demo.ts copies its
 * two Places from the migrated "Dzielnica Cesarska" route; a fresh hosted
 * database has no such route, so the same two points are written out here.
 * Safe to run on every start: existing records are kept, and the route is
 * published once ORS_API_KEY is configured.
 */
const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('DATABASE_URL is required');
const db = new PrismaClient({ datasources: { db: { url } } });
const routeId = 'preview_demo_walk_v1';
const marker = 'Technical integration demo only; not a reviewed tourist recommendation.';
const places = [
  {
    id: 'preview_demo_walk_place_1',
    name: 'Zamek Cesarski',
    latitude: 52.4078,
    longitude: 16.9195,
  },
  {
    id: 'preview_demo_walk_place_2',
    name: 'Pomnik Poznańskiego Czerwca 1956',
    latitude: 52.4072,
    longitude: 16.918,
  },
];
const transact = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
  db.$transaction(fn, { isolationLevel: 'Serializable' });

try {
  const existing = await db.route.findUnique({ where: { id: routeId } });
  if (existing && existing.description !== marker)
    throw new Error('Demo ID already belongs to another route');
  if (!existing) {
    await transact(async (tx) => {
      const city = await tx.city.upsert({
        where: { slug: 'poznan' },
        create: {
          slug: 'poznan',
          name: 'Poznań',
          country: 'Polska',
          description:
            'Stolica Wielkopolski i jedno z najstarszych polskich miast. Ostrów Tumski, renesansowy ratusz z koziołkami i Dzielnica Cesarska leżą w zasięgu krótkiego spaceru.',
          centerLatitude: 52.4064,
          centerLongitude: 16.9252,
        },
        update: {},
      });
      for (const place of places)
        await tx.place.upsert({
          where: { id: place.id },
          create: {
            id: place.id,
            cityId: city.id,
            name: '[DEMO] ' + place.name,
            description: marker,
            address: 'Poznań — technical test point',
            latitude: place.latitude,
            longitude: place.longitude,
            categoryIds: ['sightseeing'],
            visitDurationMinutes: 10,
            estimatedCostPln: 0,
            isAvailable: true,
          },
          update: {},
        });
      await tx.route.create({
        data: {
          id: routeId,
          slug: routeId,
          cityId: city.id,
          name: '[DEMO] Spacer testowy — Poznań',
          summary: 'Techniczny test aplikacji, nie rekomendacja turystyczna.',
          description: marker,
          category: 'HISTORICAL',
        },
      });
      await replaceMembership(
        tx,
        routeId,
        places.map((p) => p.id),
      );
    });
    console.warn('Demo walk created as a draft');
  }
  if (!process.env.ORS_API_KEY?.trim()) {
    console.warn('ORS_API_KEY missing: demo walk stays unpublished until the key is set');
  } else {
    const result = await publishRoute(routeId, transact, openRouteService(process.env.ORS_API_KEY));
    console.warn(
      JSON.stringify({ routeId, status: result.status, statistics: routeDto(result).statistics }),
    );
  }
} catch (error) {
  // A failed seed must not keep the API down: log it and let the server start.
  console.error(error instanceof Error ? error.message : 'Demo seed failed');
} finally {
  await db.$disconnect();
}
