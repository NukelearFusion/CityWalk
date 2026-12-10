import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { connectPreviewDatabase } from './database.js';
import { normalizeFood, importFood, fetchFood } from './osm-food.js';
const { prisma: db } = connectPreviewDatabase();
const id = Date.now() * 100;
const boundary = {
  type: 'relation',
  id: 1,
  tags: { boundary: 'administrative', admin_level: '8', name: 'Poznań' },
};
const point = {
  type: 'node',
  id,
  tags: {
    name: 'TEST OSM cafe',
    amenity: 'cafe',
    'addr:street': 'Test',
    'addr:housenumber': '1',
    opening_hours: 'Mo-Fr 09:00-17:00',
  },
  lat: 52.4,
  lon: 16.93,
};
const raw = (...elements: unknown[]) => ({ elements: [boundary, ...elements] });
let placeId: string | undefined;
after(async () => {
  if (placeId) await db.place.delete({ where: { id: placeId } });
  await db.$disconnect();
});
test('normalizes nodes and polygon centers with attribution and unknown costs', () => {
  const rows = normalizeFood(
    raw(point, {
      type: 'way',
      id: id + 1,
      tags: { name: 'TEST restaurant', amenity: 'restaurant' },
      center: { lat: 52.41, lon: 16.94 },
    }),
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.identity, 'node/' + id);
  assert.equal(rows[1]!.details.coordinateKind, 'geometry_center');
  assert.equal(rows[0]!.details.budgetStatus, 'unknown');
  assert.equal(rows[0]!.details.attribution.license, 'ODbL-1.0');
});
test('rejects failed, partial, ambiguous and duplicate responses before import', () => {
  for (const value of [
    { error: 'blocked' },
    { ...raw(point), remark: 'timeout' },
    { elements: [point] },
    raw(point, point),
    raw({ ...point, lat: 40 }),
  ])
    assert.throws(() => normalizeFood(value));
});
test('upstream failure and non-JSON bodies do not become an empty successful import', async () => {
  await assert.rejects(fetchFood(async () => new Response('busy', { status: 429 })));
  await assert.rejects(fetchFood(async () => new Response('<html>error</html>')));
});
test('idempotent import preserves reviewed Place fields and refreshes source metadata', async () => {
  const first = await importFood(db, raw(point));
  assert.equal(first.created, 1);
  const place = await db.place.findUniqueOrThrow({
    where: {
      provider_providerPlaceId: { provider: 'openstreetmap', providerPlaceId: 'node/' + id },
    },
  });
  placeId = place.id;
  assert.equal(place.isAvailable, false);
  assert.deepEqual(place.categoryIds, ['food']);
  await db.place.update({
    where: { id: place.id },
    data: { name: 'Manually reviewed title', estimatedCostPln: 30, visitDurationMinutes: 45 },
  });
  await db.osmPlaceSource.update({
    where: { placeId: place.id },
    data: {
      details: {
        review: { checked: true },
        planningFoodRole: 'coffee',
        planningReview: { note: 'Admin reviewed', reviewedBy: 'test-admin' },
        openingSchedule: { timezone: 'Europe/Warsaw', marker: 'retained' },
        budgetStatus: 'editorial_estimate',
        visitDurationStatus: 'editorial_estimate',
        reviewRequired: false,
      },
    },
  });
  const second = await importFood(
    db,
    raw({ ...point, tags: { ...point.tags, cuisine: 'polish' } }),
  );
  assert.equal(second.created, 0);
  assert.equal(second.refreshed, 1);
  const current = await db.place.findUniqueOrThrow({ where: { id: place.id } });
  assert.equal(current.name, 'Manually reviewed title');
  assert.equal(current.estimatedCostPln, 30);
  const source = await db.osmPlaceSource.findUniqueOrThrow({ where: { placeId: place.id } });
  assert.equal((source.details as { cuisine: string }).cuisine, 'polish');
  assert.equal((source.details as { planningFoodRole: string }).planningFoodRole, 'coffee');
  assert.equal(
    (source.details as { planningReview: { note: string } }).planningReview.note,
    'Admin reviewed',
  );
  assert.equal(
    (source.details as { openingSchedule: { marker: string } }).openingSchedule.marker,
    'retained',
  );
  const count = await db.place.count();
  await assert.rejects(importFood(db, { error: 'partial' }));
  assert.equal(await db.place.count(), count);
});

test('fixed centre XML accepts real nodes, filters outside nodes and rejects entities', async () => {
  const { parseCentreMap } = await import('./osm-map.js');
  const xml =
    '<osm><node id="123" lat="52.408" lon="16.933"><tag k="name" v="Cafe &amp; Bistro"/><tag k="amenity" v="cafe"/></node><node id="124" lat="52.5" lon="16.933"><tag k="name" v="Outside"/><tag k="amenity" v="restaurant"/></node></osm>';
  const rows = normalizeFood(parseCentreMap(xml), 'centre');
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.name, 'Cafe & Bistro');
  assert.throws(() => normalizeFood(parseCentreMap(xml)), /boundary/);
  assert.throws(() => parseCentreMap('<!DOCTYPE osm><osm/>'), /declarations/);
  assert.throws(() => normalizeFood({ elements: [point] }, 'centre'), /bounds/);
});
