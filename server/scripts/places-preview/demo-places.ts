import process from 'node:process';
import console from 'node:console';
import { PrismaClient } from '../../apps/api/prisma/places-preview/generated/client/index.js';

/**
 * Demo Places: thirty well-known Poznań spots so the route generator has
 * something to choose from before real content is curated. Controlled by one
 * environment variable, checked on every start:
 *
 *   DEMO_PLACES=on   → the Places below are created (or refreshed)
 *   anything else    → every Place with the `demo_poi_` prefix is deleted
 *
 * Removing them is therefore just unsetting DEMO_PLACES on Render. Prices,
 * visit times and descriptions are rough demo values, not reviewed content.
 */
const prefix = 'demo_poi_';

import { demoPlaces as places } from './demo-places-data.js';
import { replacementIdentities } from './reviewed-food-transfer.js';

const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('DATABASE_URL is required');
const db = new PrismaClient({ datasources: { db: { url } } });

try {
  if (process.env.DEMO_PLACES?.trim() === 'on') {
    const city = await db.city.findUnique({ where: { slug: 'poznan' } });
    if (!city) throw new Error('Poznań must exist before demo Places are added');
    for (const { key, ...place } of places) {
      const identity = replacementIdentities[prefix + key];
      if (identity) {
        const reviewed = await db.place.findUnique({
          where: {
            provider_providerPlaceId: { provider: 'openstreetmap', providerPlaceId: identity },
          },
          include: { osmSource: true },
        });
        if (
          reviewed?.isAvailable &&
          reviewed.cityId === city.id &&
          reviewed.osmSource &&
          (reviewed.osmSource.details as Record<string, unknown>).review &&
          (reviewed.osmSource.details as Record<string, unknown>).reviewRequired === false
        ) {
          const oldDemo = await db.place.findUnique({ where: { id: prefix + key } });
          if (oldDemo?.isAvailable)
            console.warn(
              `Reviewed replacement exists; run the reviewed transfer planner to retire duplicate ${oldDemo.id}`,
            );
          continue;
        }
      }
      const data = { ...place, cityId: city.id, isAvailable: true };
      await db.place.upsert({
        where: { id: prefix + key },
        create: { id: prefix + key, ...data },
        update: data,
      });
    }
    console.warn(`Demo Places ready: ${places.length}`);
  } else {
    const { count } = await db.place.deleteMany({ where: { id: { startsWith: prefix } } });
    if (count) console.warn(`Demo Places removed: ${count}`);
  }
} catch (error) {
  // A failed seed must not keep the API down: log it and let the server start.
  console.error(error instanceof Error ? error.message : 'Demo Places seed failed');
} finally {
  await db.$disconnect();
}
