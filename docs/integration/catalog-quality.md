# Catalogue quality report

Run from `server`:

```sh
npm run places:quality
npm run places:quality -- --preview
```

The default reads the **local main** `citywalk` database using
`apps/api/.env`. Only localhost/127.0.0.1:5433/citywalk is accepted.
`--preview` reads the existing verified preview selected by
`docs/integration/places-verification.json` or `PLACES_PREVIEW_DATABASE`.
Neither command creates a database, applies migrations, edits places or changes
availability. All catalogue reads run in a PostgreSQL read-only, repeatable-read
transaction. Existing Places migrations must already be deployed.

To save JSON without npm's command banner:

```sh
npm run --silent places:quality > /tmp/citywalk-quality.json
```

The report includes all canonical Places, including inactive imports and demos.
It does not treat legacy route stops as separate catalogue entries: multiple
routes may legitimately reference the same attraction. `summary` separates all
places with issues from available places with issues. Each issue includes the
place ID, name and availability; duplicate pairs include whether both are active.
No database URLs, user records, tokens or administrative history are exported.

## Findings

- `BUDGET_MISSING`: budget is null. The current schema normally prevents this;
  the checker also supports incomplete catalogue snapshots.
- `BUDGET_INVALID`: negative or non-integer budget.
- `FOOD_BUDGET_ZERO`: food venue has zero estimated cost; review the estimate.
  Zero remains valid for free attractions and is not classified as missing.
- `VISIT_TIME_MISSING`: visit duration is null.
- `VISIT_TIME_INVALID`: visit duration is zero, negative or not an integer.
- `HOURS_UNKNOWN`: food venue has no structured schedule (including null).
- `HOURS_INVALID`: structured schedule fails the same validation used by the
  generator. Raw OSM opening-hours text alone is not a verified schedule.

Hours are checked for food venues only. A valid schedule with closed days, even
all seven days, is known rather than unknown. The report does not determine
whether a venue is open now or verify information against external websites.

## Possible duplicates

`SOURCE_IDENTITY` means identical non-empty provider and provider-place IDs,
regardless of city. The current database uniqueness constraint normally prevents
this; checking it also protects future imported snapshots.

`NAME_AND_DISTANCE` means matching normalized names in the same city within
200 metres. Normalization removes a leading `[DEMO]`, accents, punctuation and
case differences. Different branches farther apart are retained. This is a
review hint, not proof: adjacent branches may be legitimate. Invalid coordinates
never produce a distance-based match. No automatic merge or deletion occurs.

Duplicate comparisons are pairwise; this local report is intended for the current
small catalogue. Spatial indexing/pagination should precede use on large imports.
The report returns exit code 0 even when findings exist; operational failures
return a non-zero code. It is an audit command, not a deployment gate.

Run regression checks:

```sh
npm run typecheck:places
npm run lint
npm run test:places:api
```

The client and public API contracts are unchanged. No migration is required.

## Local verification snapshot

During implementation, the local main database contained 51 canonical places,
10 available to the generator. The report found no duplicate candidates or
budget/duration issues. Eight places had unknown food schedules; only two of
those were available: Pierogarnia Stary Młyn and Frontiera. These results describe
the checked snapshot, not a permanent guarantee. The separate preview contains
unreviewed inactive imports, so its counts are intentionally higher.

## Administrator HTTP report

`GET /api/v1/admin/catalog/quality?cityId=CITY_ID` exposes the same checks for one
city in the running Places backend. The main backend mounts it when Places is
enabled. It requires the existing administrator bearer authentication; public
endpoints and the client are unchanged.

For the local preview, restart `npm run places:dev` on this branch, then run from
`server` (replace CITY_ID using the existing administrative Places listing):

```sh
npm run places:request -- GET '/api/v1/admin/catalog/quality?cityId=CITY_ID'
```

The helper reads the ignored, short-lived preview token without printing it.
The HTTP endpoint uses the server's connected database and never switches between
main and preview databases via query parameters. The existing CLI commands and
their local connection guards are unchanged.

A successful response is `{data: {city: {id, name}, generatedAt, schemaVersion,
summary, issues, duplicateCandidates}}`. It includes active and inactive canonical
Places only in the requested city, not legacy stops or other cities. Provenance
JSON, administrative history, users, database URLs and credentials are not exported.
Food schedules are validated but their full contents are not returned.

Access requires an active ADMIN/SUPER_ADMIN account with a valid token and no
pending password change. In the main backend, the email must also be confirmed;
the isolated preview uses separate synthetic test accounts. All responses through this route have
`Cache-Control: no-store`. The report has a separate limit of ten requests per
minute per IP after authentication; the global API rate limit also applies.

`cityId` is required. Unknown, repeated or nested query fields and an unexpected
body return 400; absent/invalid credentials return 401, a regular user returns 403,
and an unknown city returns 404 `CITY_NOT_FOUND`. An existing empty city returns
200 with zero counts. Unexpected database failures use the existing safe error
handler.

At most 500 Places per city are inspected. A larger catalogue returns 503
`CATALOG_CAPACITY_EXCEEDED` without a partial report; duplicate comparisons are
pairwise, so no pagination-based claim of complete detection is made. Reports run
in a PostgreSQL read-only repeatable-read transaction. No venues, availability,
history or routes are changed, and no external source/routing requests are made.
HTTP integration tests cover authentication, validation, city isolation, matching
and issue counts, data preservation, capacity and rate limits.
