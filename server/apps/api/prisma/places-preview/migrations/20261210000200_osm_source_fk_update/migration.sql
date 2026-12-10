-- Match Prisma's default onUpdate: Cascade without rewriting an applied migration.
BEGIN;
ALTER TABLE "osm_place_sources" DROP CONSTRAINT "osm_place_sources_placeId_fkey";
ALTER TABLE "osm_place_sources" ADD CONSTRAINT "osm_place_sources_placeId_fkey"
  FOREIGN KEY ("placeId") REFERENCES "places"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
