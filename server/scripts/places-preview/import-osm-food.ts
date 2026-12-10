import { parseCentreMap } from './osm-map.js';
import { readFileSync, statSync } from 'node:fs';
import { connectPreviewDatabase } from './database.js';
import { fetchFood, importFood } from './osm-food.js';
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || !['--file', '--osm-map-file'].includes(args[0]!)))
  throw new Error('Usage: places:import:food [--file overpass.json | --osm-map-file centre.osm]');
const { prisma: db, database } = connectPreviewDatabase();
try {
  let raw: unknown;
  if (args.length) {
    if (statSync(args[1]!).size > 10_000_000) throw new Error('Input exceeds 10MB');
    const content = readFileSync(args[1]!, 'utf8');
    raw = args[0] === '--osm-map-file' ? parseCentreMap(content) : JSON.parse(content);
  } else raw = await fetchFood();
  console.warn(
    JSON.stringify(
      {
        database,
        ...(await importFood(db, raw, args[0] === '--osm-map-file' ? 'centre' : 'administrative')),
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Import failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
