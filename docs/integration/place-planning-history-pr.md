# Add planning history and optimistic concurrency to the Places preview

Two administrators reading the same planning revision can no longer silently overwrite
each other: PATCH requires expectedRevision, one concurrent save succeeds, the other
returns 409 PLANNING_VERSION_CONFLICT. Successful changes atomically save before/after
snapshots, actor ID, timestamp and review note. Failed writes create no audit record.

## Changes

- Add the isolated PlacePlanningChange table; snapshots remain accessible after a
  Place/account deletion. Admin-only history endpoint supports cursor pagination.
- Return a deterministic revision from planning GET/PATCH and require it on PATCH.
  Each successful save includes a unique review ID; revision changes even for an
  explicitly reviewed save with unchanged values.
- Prevent full Place PUT from bypassing the versioned workflow for imported food
  cost/visit-duration changes. Keep published-route protection and draft synchronization.
- Mirror the main Session schema/migration in the isolated preview so both fresh and
  existing preview databases match the new main authentication schema.
- Document conflicts, history, retained snapshots and request examples in
  server/scripts/places-preview/PLANNING.md.

## Base and scope

Target main. This branch merges current main (auth sessions and AI API) with
feat/osm-food-import, which already contains the merged administrative API PR #7.
At preparation time main has #5 and #9 but not #7, so the main diff also carries the
administrative planning API prerequisite. No client changes relative to current main.

Only isolated Places backend/schema and documentation change. No main DB migration,
client/visual edit or service restart is part of this PR. No new dependency is required.

## Validation

- Updated-main backend build, typecheck and 126 tests passed during integration.
- Places typecheck, lint, formatting and all 102 HTTP/PostgreSQL tests passed.
- Real simultaneous PATCH requests on a temporary fixture returned exactly 200/409;
  one history row recorded budget 20→55 PLN. A second save with the refreshed revision
  succeeded; history pagination and retention after Place deletion were verified.
  Synthetic Place and audit rows were then cleaned up.
- Isolated migrations applied; Prisma schema diff reported no difference.
- Client diff is empty. The mirrored Session migration is byte-identical to main;
  its inherited trailing blank line triggers a cosmetic git whitespace notice and is
  retained to preserve the migration checksum. CI validates a fresh disposable DB.

## Rollout and limits

From server, generate the isolated Prisma client and apply only its migrations:

```sh
npx prisma generate --schema apps/api/prisma/places-preview/schema.prisma
npm run db:places:migrate
npm run places:dev
```

Preview admin callers must GET the current revision, then include expectedRevision
and reviewNote on PATCH. On 409 reload and reconcile explicitly; do not silently retry
with a fresh revision. This changes only the preview administrative contract.

History starts with new versioned planning writes, not earlier imports or arbitrary
DB/script mutations. There is no edit/delete history endpoint or full rollback API.
Retained actor IDs are snapshots, not account joins. This is an application audit trail,
not protection against a DB owner's direct edits. Existing published routes retain
protection, and opening-hours/budget estimates retain their previous limitations.
