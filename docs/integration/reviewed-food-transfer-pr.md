# Transfer reviewed Poznań venues without recreating demo duplicates

Ten reviewed OSM cafes/restaurants can be copied from the isolated Places database into
local main with their original IDs, budgets, visit estimates, roles, schedules, source
metadata and existing audit snapshots. Exact replay inserts nothing; conflicting target
curation, identities or history stop the transfer instead of overwriting newer values.

## Changes

- Add a read-only comparison and an isolated rehearsal using a copy of public content.
  The rehearsal applies migrations only to the copy and tests transfer twice, seed
  restart, duplicate retirement and preservation of legacy routes/stops/images.
- Add an explicit local-main apply command. It accepts only citywalk on
  localhost/127.0.0.1:5433, requires the successful rehearsal/source snapshot and unchanged
  legacy catalogue, makes a PostgreSQL custom backup, then applies existing migrations
  and writes the reviewed batch in a serializable transaction.
- Map exactly two demo replacements (Brovaria, Weranda). Unlinked copies may be made
  unavailable; route-linked copies block the operation. Other nearby name matches are
  review blockers and never automatic merges. The demo seed skips these explicit
  replacements when the reviewed canonical venue is available.
- Extract the existing 30 demo definitions unchanged into a pure data module; document
  commands, failure receipts, limits and the local execution result.

## Validation

- Places typecheck, ESLint, changed-file formatting and all 103 integration tests pass.
- Rehearsal inserted 10 venues, retired 2 demo duplicates, left 38 available Places and
  preserved legacy public content. Replay inserted zero; seed restart restored no duplicates.
- Synthetic nonempty history test preserves actor, timestamp, IDs and before/after data;
  stale plans, route-linked demos, identity/history collisions and target curation reject writes.
- Explicitly approved local-main execution completed: 10 venues, zero duplicates,
  eight weekly schedules and two unknown schedules. Existing history for these ten was
  empty, so no historical rows were invented. Backup exists with mode 0600; schema diff
  reports no difference. All ten were readable over the main API and routed generation
  returned 200. No remote production DB was contacted.
- Client diff is empty. Backups, source snapshots, verification receipts, .env files and
  generated Prisma client are ignored and excluded from this PR. No new dependency or
  migration file is added; the apply command runs already-existing preview migrations.

## Rollout

Deploy the seed guard before re-enabling demo data alongside reviewed venues. The PR
contains transfer tooling, not the ten machine-local database rows: other environments
must explicitly prepare/import/review source data. Commands are never run automatically
at application startup, except the existing demo seed's duplicate guard.

Read-only: `npm run places:transfer:plan`.
Disposable rehearsal: `npm run places:transfer:rehearse`.
User-approved local-only write: `npm run places:transfer:apply-local`.
See docs/integration/reviewed-food-transfer.md for prerequisites and result details.

The local apply creates a backup before DDL and stops with a receipt on error; it never
attempts a destructive automatic restore. Remote URLs, changed source data and stale
plans are rejected. Budget/duration estimates and unknown holiday/venue hours retain
their original qualifications; the transfer creates no routes or automatic publications.
