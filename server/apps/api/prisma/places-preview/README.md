# Places: isolated migration preview

This directory is a **tested schema/migration candidate**, not the schema used by the
running API. `../schema.prisma` and the active migration directory are unchanged.
Do not run a migration against the development database just to inspect this work.

## Model

`Place` owns city, name/description/address, coordinates, category IDs, visit duration,
estimated cost, optional image/provider identity and availability. Category IDs are
`sightseeing`, `food`, `entertainment`, `nature`. Provider identity is unique by
provider + providerPlaceId. City and referenced Place deletion are restricted.

`RouteStop.placeId` is nullable during expansion. All old stop columns, IDs, route
membership, ordering, timestamps and saved-plan references are retained. No records
or columns are removed. The migration links every existing stop; future legacy writes
can still produce NULL until the application write path is migrated.

## Deduplication

Merge only stops whose city, name, description, latitude/longitude, image, category,
cost, visit time and address all match exactly. No name-only merge, case folding,
coordinate rounding or fuzzy matching. Different categories remain separate candidates,
not automatically unioned. Ambiguous identity is for manual review.

IDs are deterministic: `place_legacy_` + the smallest original stop ID in the exact
match group. `legacySourceStopId` records provenance; it is not a mutable natural key.
Original stop IDs stay unchanged, including those referenced by saved plans.
Imported Places start unavailable pending review; this does not hide legacy routes,
because the current API still reads RouteStop. No new public Place endpoint is enabled.

Repeated identical stops *inside the same route* retain every membership/position.
The later contract forbids duplicate Place IDs in a route: audit and explicitly resolve
such routes before adding a route/place uniqueness constraint. No such constraint is
silently imposed during this lossless expansion.

## Verify locally

Prerequisites: Docker running, `server` dependencies installed, populated local
Compose database `citywalk` on 5433, existing `apps/api/.env` configured for it.

```bash
cd server
npm run db:places:verify
```

The verifier:

1. Refuses non-local source URLs or a database other than `citywalk`.
2. Creates uniquely named `citywalk_places_preview_<timestamp>` and `_rollback` DBs.
3. Applies baseline migrations, copies only cities/routes/stops (no accounts/tokens).
4. Adds synthetic duplicates/conflicts only in the preview DB.
5. Applies candidate migrations using the preview schema, checks legacy content hashes,
   links, city boundaries, exact/ambiguous identity and delete restrictions.
6. Compares the migrated database to the candidate schema and generates a client
   **only into this directory's ignored `generated/client`**, not `@prisma/client`.
7. Repeats Prisma deploy to verify its no-op behavior.
8. Forces a transaction failure in the rollback DB and verifies no new table/column or
   data change remains. Confirms source content is unchanged.
9. Writes a credentials-free report to `docs/integration/places-verification.json`.

Test DBs remain available for inspection; the script never drops an existing database.
Every run uses fresh names. Raw migration SQL is not designed for repeated execution:
repeat deployment through Prisma migration tracking, as the verifier does.

## Constraints of this stage

The active backend, frontend and planner do not use Place yet. Nullable placeId does
not establish a permanent source of truth: old edits can diverge from the new snapshot.
Before production adoption, implement canonical Place reads/writes, duplicate membership
validation, same-city checks, published-route edit restrictions, and a coordinated write
cutover/backfill under maintenance or a tested dual-write approach.

The SQL transfer is transactional. PostgreSQL locking is intentional; schedule and
measure it before adoption on a larger database. Existing conflicting content is retained,
not normalized or made publicly available. API/Zod validation and availability review
must precede exposure. The preview is not full compliance with the revised OpenAPI.
