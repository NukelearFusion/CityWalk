import { Prisma as PrismaValues } from '../../apps/api/prisma/places-preview/generated/client/index.js';
import { createHash } from 'node:crypto';
import type {
  PrismaClient,
  Prisma,
  Place,
  OsmPlaceSource,
  PlacePlanningChange,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';
export const reviewedIdentities = [
  'node/430266133',
  'node/1084218513',
  'node/430552685',
  'node/430552833',
  'node/431337371',
  'node/6525542573',
  'node/430552658',
  'node/3778562773',
  'node/2500594131',
  'node/431337276',
];
// Reviewed explicit mappings; similar names are never automatically merged.
export const replacementIdentities: Record<string, string> = {
  demo_poi_brovaria: 'node/6525542573',
  demo_poi_weranda: 'node/430266133',
};
type Db = PrismaClient | Prisma.TransactionClient;
export type Bundle = { place: Place; source: OsmPlaceSource; history: PlacePlanningChange[] };
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, sorted(x)]),
    );
  return v;
}
export const digest = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(sorted(JSON.parse(JSON.stringify(v)))))
    .digest('hex');
export const sameName = (a: string, b: string) => key(a) === key(b);
function key(v: string) {
  return v
    .replace(/^\[DEMO\]\s*/i, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
export function metres(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const r = Math.PI / 180;
  const dlat = (b.latitude - a.latitude) * r,
    dlon = (b.longitude - a.longitude) * r;
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
export async function readReviewed(db: Db): Promise<Bundle[]> {
  const places = await db.place.findMany({
    where: { provider: 'openstreetmap', providerPlaceId: { in: reviewedIdentities } },
    include: { osmSource: true, city: true },
    orderBy: { providerPlaceId: 'asc' },
  });
  if (places.length !== 10) throw Error('Exactly ten reviewed OSM identities are required');
  const result: Bundle[] = [];
  for (const row of places) {
    const { osmSource, city, ...place } = row;
    const d = osmSource?.details as Record<string, unknown> | undefined;
    if (
      !osmSource ||
      !place.isAvailable ||
      city.slug !== 'poznan' ||
      city.name !== 'Poznań' ||
      !d?.review ||
      d.reviewRequired !== false ||
      !['meal', 'coffee'].includes(String(d.planningFoodRole)) ||
      place.estimatedCostPln <= 0 ||
      place.visitDurationMinutes <= 0
    )
      throw Error('Reviewed venue is incomplete: ' + place.name);
    result.push({
      place,
      source: osmSource,
      history: await db.placePlanningChange.findMany({
        where: { placeId: place.id },
        orderBy: { id: 'asc' },
      }),
    });
  }
  return result;
}
export async function inventory(db: Db) {
  const tables = await db.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
  const names = tables.map((t) => t.tablename);
  const missing = ['places', 'osm_place_sources', 'place_planning_changes'].filter(
    (t) => !names.includes(t),
  );
  const cities = await db.city.findMany({
    where: { slug: 'poznan' },
    select: { id: true, name: true, slug: true },
  });
  const city = cities.length === 1 && cities[0]!.name === 'Poznań' ? cities[0] : null;
  const places =
    names.includes('places') && city
      ? await db.place.findMany({ where: { cityId: city.id }, orderBy: { id: 'asc' } })
      : [];
  const legacy = await db.$queryRaw<
    { id: string; name: string; address: string; latitude: number; longitude: number }[]
  >`SELECT s.id,s.name,s.address,s.latitude,s.longitude FROM route_stops s JOIN routes r ON r.id=s."routeId" JOIN cities c ON c.id=r."cityId" WHERE c.slug='poznan' ORDER BY s.id`;
  return { missing, city, places, legacy };
}
export async function planTransfer(db: Db, bundles: Bundle[]) {
  const target = await inventory(db);
  const blockers: string[] = [];
  if (target.missing.length)
    blockers.push('Target requires Places migrations: ' + target.missing.join(', '));
  if (!target.city) blockers.push('Exactly one Poznań city with slug poznan is required');
  const retireDemoIds: string[] = [];
  const entries = [];
  for (const bundle of bundles) {
    const p = bundle.place;
    const exact = target.places.find(
      (t) => t.provider === 'openstreetmap' && t.providerPlaceId === p.providerPlaceId,
    );
    const knownDemos = Object.entries(replacementIdentities)
      .filter(([, identity]) => identity === p.providerPlaceId)
      .map(([id]) => id);
    const similar = target.places.filter(
      (t) =>
        t.id !== exact?.id &&
        !knownDemos.includes(t.id) &&
        sameName(t.name, p.name) &&
        metres(t, p) < 200,
    );
    const legacyMatches = target.legacy.filter(
      (t) => sameName(t.name, p.name) && metres(t, p) < 200,
    );
    if (similar.length) blockers.push('Possible duplicate requires manual mapping: ' + p.name);
    if (!target.places.length && legacyMatches.length)
      blockers.push('Legacy duplicate must be resolved after migration: ' + p.name);
    if (target.places.some((t) => t.id === p.id && t.id !== exact?.id))
      blockers.push('Place ID collision: ' + p.id);
    if (exact) {
      if (exact.id !== p.id || digest(exact) !== digest(p))
        blockers.push('Existing canonical Place differs; no automatic overwrite: ' + p.name);
      if (!target.missing.length) {
        const source = await db.osmPlaceSource.findUnique({ where: { placeId: exact.id } });
        if (digest(source) !== digest(bundle.source))
          blockers.push('Existing provenance differs: ' + p.name);
      }
    }
    if (!target.missing.length) {
      const identityOwner = await db.osmPlaceSource.findUnique({
        where: { providerPlaceId: bundle.source.providerPlaceId },
      });
      if (identityOwner && identityOwner.placeId !== p.id)
        blockers.push('Source identity collision: ' + p.name);
      for (const h of bundle.history) {
        const old = await db.placePlanningChange.findFirst({
          where: { OR: [{ id: h.id }, { placeId: h.placeId, revision: h.revision }] },
        });
        if (old && digest(old) !== digest(h)) blockers.push('History collision: ' + h.id);
      }
      for (const id of knownDemos) {
        const demo = target.places.find((t) => t.id === id);
        if (!demo?.isAvailable) continue;
        if (!sameName(demo.name, p.name) || metres(demo, p) > 200)
          blockers.push('Explicit demo mapping no longer matches: ' + id);
        else if (await db.routeStop.count({ where: { placeId: id } }))
          blockers.push('Duplicate demo belongs to a route; manual review required: ' + id);
        else retireDemoIds.push(id);
      }
    }
    entries.push({
      name: p.name,
      sourcePlaceId: p.id,
      identity: p.providerPlaceId,
      action: exact ? 'unchanged' : 'create',
      budgetPln: p.estimatedCostPln,
      visitMinutes: p.visitDurationMinutes,
      historyCount: bundle.history.length,
      openingScheduleKnown: Boolean(
        (bundle.source.details as Record<string, unknown>).openingSchedule,
      ),
      possibleDuplicateIds: similar.map((t) => t.id),
      legacyDuplicateIds: legacyMatches.map((t) => t.id),
    });
  }
  const creates = entries.filter((e) => e.action === 'create').length;
  const activeAfter =
    target.places.filter((p) => p.isAvailable).length + creates - retireDemoIds.length;
  if (activeAfter > 40) blockers.push('Generator capacity would exceed 40 available candidates');
  const state = {
    entries,
    retireDemoIds,
    blockers,
    activeAfter,
    missingTables: target.missing,
    targetCity: target.city,
    legacyStops: target.legacy.length,
  };
  return { ...state, fingerprint: digest({ state, bundles, target }) };
}
export async function applyRehearsal(
  db: PrismaClient,
  bundles: Bundle[],
  expectedFingerprint: string,
) {
  return applyChecked(db, bundles, expectedFingerprint, /^citywalk_transfer_rehearsal_\d+$/);
}
export function assertLocalMainUrl(value: string) {
  const url = new URL(value);
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.port !== '5433' ||
    url.pathname !== '/citywalk'
  )
    throw Error('Only local citywalk on localhost:5433 is allowed');
  return url;
}
export async function applyLocalMain(
  db: PrismaClient,
  bundles: Bundle[],
  expectedFingerprint: string,
  localUrl: string,
) {
  assertLocalMainUrl(localUrl);
  return applyChecked(db, bundles, expectedFingerprint, /^citywalk$/);
}
async function applyChecked(
  db: PrismaClient,
  bundles: Bundle[],
  expectedFingerprint: string,
  allowedDatabase: RegExp,
) {
  const [databaseRow] = await db.$queryRaw<
    { database: string }[]
  >`SELECT current_database() AS database`;
  const database = databaseRow?.database;
  if (!database || !allowedDatabase.test(database))
    throw Error('Destination database does not match the explicitly allowed target');
  return db.$transaction(
    async (tx) => {
      const plan = await planTransfer(tx, bundles);
      if (plan.fingerprint !== expectedFingerprint) throw Error('Plan is stale; compare again');
      if (plan.blockers.length) throw Error('Blocked transfer: ' + plan.blockers.join('; '));
      let created = 0,
        histories = 0;
      for (const bundle of bundles) {
        const existing = await tx.place.findUnique({ where: { id: bundle.place.id } });
        if (!existing) {
          if (bundle.place.cityId !== plan.targetCity!.id)
            throw Error('City IDs differ; explicit city mapping required');
          await tx.place.create({ data: bundle.place });
          await tx.osmPlaceSource.create({
            data: {
              ...bundle.source,
              details:
                bundle.source.details === null ? PrismaValues.JsonNull : bundle.source.details,
            },
          });
          created++;
        }
        for (const h of bundle.history)
          if (!(await tx.placePlanningChange.findUnique({ where: { id: h.id } }))) {
            await tx.placePlanningChange.create({
              data: {
                ...h,
                before: h.before === null ? PrismaValues.JsonNull : h.before,
                after: h.after === null ? PrismaValues.JsonNull : h.after,
              },
            });
            histories++;
          }
      }
      for (const id of plan.retireDemoIds)
        await tx.place.update({ where: { id }, data: { isAvailable: false } });
      return { created, histories, retiredDemos: plan.retireDemoIds.length };
    },
    { isolationLevel: 'Serializable', timeout: 60000 },
  );
}
