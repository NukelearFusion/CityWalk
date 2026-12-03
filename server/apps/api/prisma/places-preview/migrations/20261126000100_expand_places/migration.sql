-- Expand-only migration. Run the preview verifier before scheduling any production cutover.
-- All DDL and data changes are atomic. No legacy column or row is removed.
BEGIN;
LOCK TABLE "route_stops" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "routes" IN SHARE MODE;

-- CreateEnum
CREATE TYPE "PlaceCategory" AS ENUM ('sightseeing', 'food', 'entertainment', 'nature');

-- AlterTable
ALTER TABLE "route_stops" ADD COLUMN     "placeId" TEXT;

-- CreateTable
CREATE TABLE "places" (
    "id" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "categoryIds" "PlaceCategory"[],
    "visitDurationMinutes" INTEGER NOT NULL,
    "estimatedCostPln" INTEGER NOT NULL,
    "imageUrl" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT,
    "providerPlaceId" TEXT,
    "legacySourceStopId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "places_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "places_legacySourceStopId_key" ON "places"("legacySourceStopId");

-- CreateIndex
CREATE INDEX "places_cityId_isAvailable_idx" ON "places"("cityId", "isAvailable");

-- CreateIndex
CREATE UNIQUE INDEX "places_provider_providerPlaceId_key" ON "places"("provider", "providerPlaceId");

-- CreateIndex
CREATE INDEX "route_stops_placeId_idx" ON "route_stops"("placeId");

-- AddForeignKey
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "places"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "places" ADD CONSTRAINT "places_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Merge only byte-for-byte equal place content within the same city. No fuzzy matching,
-- trimming, coordinate rounding or merging by name alone is permitted here.
CREATE TEMP TABLE "_legacy_place_map" ON COMMIT DROP AS
SELECT s.id AS stop_id,
  'place_legacy_' || MIN(s.id) OVER (
    PARTITION BY r."cityId", s.name, s.description, s.latitude, s.longitude,
      s."imageUrl", s.category, s."costPln", s."visitMinutes", s.address
  ) AS place_id
FROM "route_stops" s JOIN "routes" r ON r.id = s."routeId";

INSERT INTO "places" (
  id, "cityId", name, description, address, latitude, longitude, "categoryIds",
  "visitDurationMinutes", "estimatedCostPln", "imageUrl", "isAvailable",
  "legacySourceStopId", "createdAt", "updatedAt"
)
SELECT DISTINCT ON (m.place_id)
  m.place_id, r."cityId", s.name, s.description, s.address, s.latitude, s.longitude,
  ARRAY[(CASE s.category
    WHEN 'SIGHTSEEING' THEN 'sightseeing'
    WHEN 'FOOD' THEN 'food'
    WHEN 'ENTERTAINMENT' THEN 'entertainment'
    WHEN 'NATURE' THEN 'nature'
  END)::"PlaceCategory"],
  s."visitMinutes", s."costPln", s."imageUrl", false,
  s.id, s."createdAt", s."updatedAt"
FROM "route_stops" s JOIN "routes" r ON r.id = s."routeId"
JOIN "_legacy_place_map" m ON m.stop_id = s.id
ORDER BY m.place_id, s.id;

UPDATE "route_stops" s SET "placeId" = m.place_id
FROM "_legacy_place_map" m WHERE m.stop_id = s.id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "route_stops" WHERE "placeId" IS NULL) THEN
    RAISE EXCEPTION 'Place migration left unlinked legacy stops';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "route_stops" s JOIN "routes" r ON r.id=s."routeId"
    JOIN "places" p ON p.id=s."placeId"
    WHERE p."cityId" IS DISTINCT FROM r."cityId"
      OR p.name IS DISTINCT FROM s.name OR p.description IS DISTINCT FROM s.description
      OR p.address IS DISTINCT FROM s.address OR p.latitude IS DISTINCT FROM s.latitude
      OR p.longitude IS DISTINCT FROM s.longitude OR p."imageUrl" IS DISTINCT FROM s."imageUrl"
      OR p."visitDurationMinutes" IS DISTINCT FROM s."visitMinutes"
      OR p."estimatedCostPln" IS DISTINCT FROM s."costPln"
  ) THEN
    RAISE EXCEPTION 'Place migration changed legacy content';
  END IF;
END $$;
COMMIT;
