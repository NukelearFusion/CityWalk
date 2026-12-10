# Admin venue planning API

Branch `feat/place-planning-admin` follows PR #5. Backend preview only; no client or
main schema/database changes. Restart `npm run places:dev` from this checkout's server
folder, then use the local token helper (15-minute preview-admin token).

Endpoints:

- GET `/api/v1/admin/places/:id/planning` — current cost, visit minutes, food role,
  schedule and last administrative review.
- PATCH the same path — partial update; omitted fields are preserved. Required
  `reviewNote` (1–1000 trimmed characters), `expectedRevision` from GET, and at least one editable field.

This first version supports imported OSM Places with category food, including all ten
reviewed venues. Other Places return 409 PLANNING_NOT_SUPPORTED. Unknown IDs return
404; unauthenticated/regular users get 401/403. No availability change or auto-publication.

```sh
npm run places:request -- GET /api/v1/admin/places
# Replace PLACE_ID with an imported food Place.
npm run places:request -- GET /api/v1/admin/places/PLACE_ID/planning
npm run places:request -- PATCH /api/v1/admin/places/PLACE_ID/planning '{"expectedRevision":"COPY_REVISION_FROM_GET","estimatedCostPln":60,"visitDurationMinutes":35,"foodRole":"coffee","reviewNote":"Checked menu; short coffee break estimate"}'
```

Fields: estimatedCostPln integer 0–2000 (PLN/person estimate), visitDurationMinutes integer
1–480, foodRole meal|coffee, openingSchedule structured object or null (unknown).
Schedules use Europe/Warsaw, seven weekday arrays Monday first, local minute intervals
[start,end] with start 0–1439 and end greater than start, at most 2880 for overnight.
Empty array means closed. Each day has at most eight intervals. Source must be an HTTPS
URL; checkedOn and exception keys must be real YYYY-MM-DD dates. At most 366 exceptions.

```json
{
  "expectedRevision": "COPY_REVISION_FROM_GET",
  "openingSchedule": {
    "timezone": "Europe/Warsaw",
    "weekly": [
      [],
      [[720, 1260]],
      [[720, 1260]],
      [[720, 1260]],
      [[720, 1260]],
      [[720, 1260]],
      [[720, 1260]]
    ],
    "exceptions": { "2026-12-25": [] },
    "source": "https://example.com/official-hours",
    "checkedOn": "2026-12-10"
  },
  "reviewNote": "Example only: replace source and hours with verified venue data"
}
```

All responses use {data}, are no-store, and omit upstream provenance unrelated to the
planning view. Writes lock Place then dependent routes in serializable retried
transactions. Published dependencies reject all planning edits with 409 until unpublished.
Draft cost/time edits synchronize RouteStop compatibility fields and invalidate stored
walking stats. Role/hour changes affect generation and stale in-flight results are
rejected. User ID, timestamp and review note appear in the latest-review summary; full snapshots are available through the history endpoint. Upstream attribution remains intact; OSM refresh preserves admin review.

Review-food and review-hours manifests refuse to overwrite a Place with admin planning
edits. Reconcile manually rather than blindly rerunning those setup commands.
No external source is fetched by this endpoint; submitted URLs are provenance only.
Budget/duration remain planning estimates; schedules are not live table/open-now guarantees.

## Revision protection and history

Every planning GET/PATCH response includes `revision`. PATCH now requires
`expectedRevision` copied from the last GET. Missing/malformed revision returns 400;
a stale one returns 409 PLANNING_VERSION_CONFLICT without changing settings/history.
Reload, review the new settings and explicitly resubmit; do not silently retry with a
fresh revision. Full Place PUT cannot bypass this workflow to change cost/visit time
of imported food Places (409 USE_PLANNING_API).

History: GET `/api/v1/admin/places/:id/planning/history?limit=20&cursor=ID`.
Admin-only, no-store, newest first, limit 1–100. Response has `{data,nextCursor}`.
Use nextCursor unchanged; no cursor means first page. Each record includes before/after
planning snapshots, saved revision, actor ID, timestamp and review note. History and
settings save atomically; failed/conflicting requests create no history. There is no
API to edit/delete history. Snapshot history survives Place/account deletion and can
still be read using the deleted Place ID. This is an application audit trail, not a
DB-owner tamper-proof ledger; pre-existing changes are not backfilled.

Example: first GET planning, copy its revision, then:

```sh
npm run places:request -- PATCH /api/v1/admin/places/PLACE_ID/planning '{"expectedRevision":"COPY_64_CHAR_REVISION_FROM_GET","estimatedCostPln":60,"reviewNote":"Checked menu"}'
npm run places:request -- GET /api/v1/admin/places/PLACE_ID/planning/history
```

Apply `npm run db:places:migrate` and regenerate isolated Prisma client after pulling
this change. Preview schema also mirrors the new main Session model/migration for
fresh DB compatibility; no real user sessions or account data are copied from main.
