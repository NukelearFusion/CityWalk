# Add admin venue planning API to the isolated Places preview

Administrators can read and partially update an imported food venue's planning settings
without editing setup scripts. For example, PATCH can change a meal stop to a 35-minute
coffee break, update its budget and replace or clear its weekly opening schedule.
Omitted fields and upstream attribution are preserved.

## Changes

- Add preview-admin GET/PATCH `/api/v1/admin/places/:id/planning` with strict validation
  and a required review note. Store last reviewer ID, timestamp and note.
- Support estimated cost, visit duration, meal/coffee role and Warsaw opening schedules
  with real calendar dates, HTTPS provenance and bounded weekday/exception intervals.
- Reject writes while dependent routes are published; synchronize draft cost/time
  compatibility fields and invalidate stored walking statistics transactionally.
- Preserve admin review through OSM refresh. Setup review manifests refuse to overwrite
  administratively curated records. Add PATCH support to the local request helper.
- Document requests and limits in server/scripts/places-preview/PLANNING.md.

## Validation

- Places typecheck, ESLint, changed-file formatting and all 101 HTTP/PostgreSQL regression
  tests pass. Tests cover auth, invalid patches, preserved fields, clearing schedules,
  published-route conflicts, atomic draft synchronization and import preservation.
- Live restarted API verified cost 20→55 PLN, meal→coffee, visit 60→35 minutes and a
  weekday schedule/date exception on a synthetic fixture. Readback matched; invalid
  budget returned 400 and no-auth returned 401 without writes. Fixture was removed.
- Client diff is empty. No schema migration or main database write in this change.

## Scope and rollout

This PR depends on #5. While #5 is open, target `feat/osm-food-import`; after it merges,
retarget this PR to main and confirm the diff contains only this follow-up change.

Only imported OSM Places with category food are supported (409 otherwise). Existing
admin PUT remains available; this is a dedicated planning workflow, not a general Place
editor or full audit history. Budgets/durations are editorial estimates; hours are not
live guarantees. This endpoint neither fetches submitted URLs nor publishes/enables Places.

Restart the isolated preview API on 4050 to load the routes. Client and main API on 4000
are unchanged; real venue values were not modified by the live smoke test.
