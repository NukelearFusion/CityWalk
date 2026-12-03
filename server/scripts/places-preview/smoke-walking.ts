import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { connectPreviewDatabase, serverRoot } from './database.js';
import { routeInclude, placeList } from './route-model.js';
import { openRouteService } from './walking.js';
import { ApiError } from './contracts.js';
const env = parse(readFileSync(resolve(serverRoot, '.env.places-preview')));
const key = process.env.ORS_API_KEY?.trim() || env.ORS_API_KEY?.trim();
if (!key) throw new Error('ORS_API_KEY is empty in local preview settings');
const { prisma, database } = connectPreviewDatabase();
try {
  const route = await prisma.route.findFirst({
    where: { name: 'Dzielnica Cesarska' },
    include: routeInclude,
  });
  if (!route) throw new Error('Preview route not found');
  const result = await openRouteService(key)(placeList(route));
  const report = {
    checkedAt: new Date().toISOString(),
    database,
    routeId: route.id,
    routeTitle: route.name,
    source: result.source,
    geometryType: result.geometry.type,
    geometryPointCount: result.geometry.coordinates.length,
    statistics: result.statistics,
    persisted: false,
    published: false,
  };
  writeFileSync(
    resolve(serverRoot, '../docs/integration/walking-live-verification.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.warn(JSON.stringify(report, null, 2));
} catch (e) {
  console.error(
    e instanceof ApiError
      ? `${e.code}: ${e.message}`
      : 'Walking smoke check failed; verify local preview setup',
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
