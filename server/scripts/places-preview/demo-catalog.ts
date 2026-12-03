import { createHash } from 'node:crypto';
import { connectPreviewDatabase } from './database.js';

const prefix = 'preview_demo_catalog_';
const marker =
  'Technical catalog demo only; prices, visits and availability are test values, not tourist advice.';
const existingDemoMarker =
  'Technical integration demo only; not a reviewed tourist recommendation.';
const physicalKey = (p: { name: string; latitude: number; longitude: number }) =>
  JSON.stringify([p.name.replace(/^\[DEMO\] /, ''), p.latitude, p.longitude]);
if (process.argv.slice(2).some((arg) => arg !== '--remove'))
  throw new Error('Only --remove is supported');
const { prisma: db, database } = connectPreviewDatabase();
try {
  if (process.argv.includes('--remove')) {
    const result = await db.place.deleteMany({
      where: { id: { startsWith: prefix }, description: marker },
    });
    console.warn(
      `Removed ${result.count} owned catalog fixtures from ${database}; original walk demo retained`,
    );
  } else {
    const summary = await db.$transaction(
      async (tx) => {
        const city = await tx.city.findFirst({ where: { name: 'Poznań' } });
        if (!city) throw new Error('Copied Poznań city is required');
        const sources = await tx.place.findMany({
          where: { cityId: city.id, legacySourceStopId: { not: null } },
          orderBy: { id: 'asc' },
        });
        if (!sources.length) throw new Error('Run preview migration verification first');
        const existing = await tx.place.findMany({ where: { cityId: city.id } });
        if (existing.filter((p) => p.description === existingDemoMarker).length !== 2)
          throw new Error('Run npm run places:demo first to prepare the original two demo Places');
        const seen = new Set(
          existing.filter((p) => p.description === existingDemoMarker).map(physicalKey),
        );
        const desired = [];
        for (const p of sources) {
          if (seen.has(physicalKey(p)) || !p.categoryIds.length) continue;
          seen.add(physicalKey(p));
          desired.push({
            source: p,
            id: prefix + createHash('sha256').update(p.id).digest('hex').slice(0, 20),
          });
        }
        const byId = new Map(existing.map((p) => [p.id, p]));
        for (const item of desired) {
          const collision = byId.get(item.id);
          if (collision && collision.description !== marker)
            throw new Error('Catalog ID collision; no changes made');
        }
        const added = desired.filter((p) => !byId.has(p.id));
        const availableBefore = existing.filter((p) => p.isAvailable).length;
        if (availableBefore + added.length > 30)
          throw new Error('Catalog would exceed the preview generator candidate capacity');
        for (const { id, source: p } of added)
          await tx.place.create({
            data: {
              id,
              cityId: city.id,
              name: '[DEMO] ' + p.name,
              description: marker,
              address: p.address.trim() || 'Poznań — technical test point',
              latitude: p.latitude,
              longitude: p.longitude,
              categoryIds: p.categoryIds,
              visitDurationMinutes: 10,
              estimatedCostPln: 0,
              isAvailable: true,
            },
          });
        return {
          database,
          added: added.length,
          availableDemoTotal: availableBefore + added.length,
          categories: [...new Set(desired.flatMap((p) => p.source.categoryIds))],
          originalPlacesModified: false,
        };
      },
      { isolationLevel: 'Serializable' },
    );
    console.warn(JSON.stringify(summary, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Demo catalog setup failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
