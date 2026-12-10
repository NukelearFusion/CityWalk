# PR: Add OSM food import and time-aware Places preview generation

## Result

The isolated Places backend can import real central Poznań cafes/restaurants, retain
source attribution, and generate walks with at most one meal and one coffee break.
For example, `startAt: "2026-12-15T13:00:00+01:00"` checks that the full visit fits
published Warsaw opening hours; a 06:00 start rejects known closed venues.
Requests without startAt keep the existing untimed behaviour.

## Changes

- Add an isolated Prisma provenance table, guarded transactional OSM import and fixed
  centre XML adapter. Exact identities are idempotent; curated data survives refresh.
- Add reviewed manifests for ten venues (budget, visit estimate, meal/coffee role).
  Eight weekly schedules are confirmed; Stary Młyn and Frontiera remain unknown.
- Check real ORS per-leg walking times, whole visits, overnight/weekend/DST behaviour,
  explicit date exceptions and concurrent edits. Return unknown hours explicitly.
- Keep search bounded at 40 candidates, six provider calls and eight stops.
- Document fresh/existing preview setup, migration, import, review and API requests.

## Validation

- Main backend build and typecheck passed; 62 main API tests passed.
- Places typecheck and all 99 preview regression tests passed, including provenance
  authorization.
- ESLint passed. Isolated migrations applied successfully; Prisma schema diff reports no difference.
  Review found and fixed FK onUpdate drift with an additive follow-up migration.
- Live restarted API verified daytime success, early-morning/Monday rejection,
  missing-timezone validation and backwards-compatible untimed generation.
- Formatting of changed backend code and git diff --check passed.
- Fresh disposable verifier was not rerun locally to preserve the running operator
  catalogue/report; CI remains responsible for that fresh-database path.
- Client diff is empty. Main Prisma schema and main database were not migrated.

## Limits and rollout

This is the local preview on 4050, not a production/main API deployment. Local DB held
131 OSM venues (10 enabled); those records, credentials, snapshots and generated client
are not shipped in Git. Teammates must run setup/import/review themselves.

Budget and duration are planning estimates; five venue price allowances are explicitly
unverified. Published weekly hours do not guarantee holiday, temporary closure, kitchen
last-order, reservation or table availability. Unknown schedules remain eligible and
are labelled unknown. No fake live-open claims or automatic publication.

Apply the isolated migration and restart the preview. For a fresh catalogue, follow
[setup instructions](docs/integration/osm-food-import.md); verifier creates/selects a new preview DB,
so do not use it as a restart command. OSM/ORS calls are manual or request-triggered;
CI tests do not require external keys. ODbL attribution is retained in provenance;
review downstream attribution obligations before publishing data to clients.

No client or visual changes. The main application API remains unchanged; optional
time-aware generation is available only in the isolated Places preview.
