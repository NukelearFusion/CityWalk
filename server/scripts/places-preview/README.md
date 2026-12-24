# Places API — isolated local preview

This is a real HTTP/PostgreSQL prototype running against the migration preview only.
It is not mounted into the application on port 4000. The client on 8081 is unchanged.
The active database has not been migrated to Places.

## Start

From `server`, with Docker and the local development DB available:

```bash
npm run db:places:verify  # FIRST TIME ONLY: creates a fresh preview and isolated Prisma client
npm run typecheck:places
npm run test:places:api
npm run places:dev
```

The preview binds **127.0.0.1:4050** only. It reads the verified test database name
from `docs/integration/places-verification.json`. `PLACES_PREVIEW_DATABASE` may select
another `citywalk_places_preview_<digits>` DB, never citywalk, a rollback DB or a remote URL.

Health: http://127.0.0.1:4050/health

The server creates a local test-only operator in the preview DB with password login
disabled. It signs a 15-minute preview-specific access token using a fresh random key.
The token is stored in ignored `server/.env.places-preview-token` with permissions 0600;
it is never printed. Do not add this file to Git or share it.

The main application's cookies/tokens do not authenticate against the preview.
This is not the target login/refresh/email-verification implementation. Tokens from
an older preview process stop working when the process restarts.

## Read/admin requests

With the preview running, in another terminal:

```bash
cd server
npm run places:request -- GET /api/v1/admin/places
npm run places:request -- GET /api/v1/admin/places/PLACE_ID
```

The helper reads the local token and sends it **only to 127.0.0.1:4050**. It refuses
expired credentials and redirects. Restart the preview in its terminal for a fresh token.
The root `/api/v1` itself has no endpoint and returns 404, like the main API.

## Implemented endpoints

| Method | Path                     | Access                           |
| ------ | ------------------------ | -------------------------------- |
| GET    | /api/v1/places/:id       | Anonymous, available Places only |
| GET    | /api/v1/admin/places     | Preview admin, all Places        |
| GET    | /api/v1/admin/places/:id | Preview admin                    |
| POST   | /api/v1/admin/places     | Preview admin                    |
| PUT    | /api/v1/admin/places/:id | Preview admin, full replacement  |
| DELETE | /api/v1/admin/places/:id | Preview admin, unreferenced only |

All successes use `{data}`; deletion is 204 with no body. Public DTOs omit availability,
provider identity and provenance. Legacy migrated Places start unavailable, so their public
GET returns 404 until they are reviewed and enabled. Admin list is the right way to inspect them.
No query filters/pagination are accepted on these Place endpoints.

Example body (replace CITY_ID with a city from the preview):

```json
{
  "cityId": "CITY_ID",
  "name": "Test place",
  "description": "Description",
  "address": "Address, Poznań",
  "latitude": 52.4083,
  "longitude": 16.9342,
  "categoryIds": ["sightseeing"],
  "visitDurationMinutes": 30,
  "estimatedCostPln": 0,
  "isAvailable": true,
  "imageUrl": null
}
```

POST and PUT require every editable field except imageUrl, whose omission clears it.
Text is trimmed, numbers are JSON numbers, unknown fields are rejected. Available
Places require nonempty description/address/categories. An unavailable draft can be
incomplete. Category IDs are unique, lower-case and returned in the fixed contract order.
City is immutable. Provider identity and IDs cannot be set through these writes.

## Write safety

- Serializably retried transactions lock Place and referenced route rows.
- Changing coordinates, availability, cost or visit time conflicts with any published dependency.
- Safe metadata/category changes are allowed without modifying stored route stats.
- Referenced Places cannot be deleted, including draft references.
- Valid writes update linked legacy stop name/description/address/image and routing values
  in the same transaction. Draft-only routing changes reset their legacy stored statistics.
- Current DB user state is checked on every admin request; non-admin, disabled and
  initial-password accounts cannot manage Places. Auth responses have no-store.

## Canonical preview routes (2026-11-26)

The same preview now serves admin routes using canonical Places:

| Method | Path                               | Meaning                                     |
| ------ | ---------------------------------- | ------------------------------------------- |
| GET    | /api/v1/admin/routes               | Full admin list                             |
| POST   | /api/v1/admin/routes               | Create an empty draft                       |
| GET    | /api/v1/admin/routes/:id           | Embedded Places and category union          |
| PUT    | /api/v1/admin/routes/:id           | Replace draft metadata                      |
| PUT    | /api/v1/admin/routes/:id/stops     | Replace the complete ordered placeIds list  |
| POST   | /api/v1/admin/routes/:id/unpublish | Repeat-safe unpublish                       |
| DELETE | /api/v1/admin/routes/:id           | Delete draft/memberships, retain Places     |
| GET    | /api/v1/admin/routes/:id/estimates | Preview-only approximate time/cost/distance |

```bash
npm run places:request -- GET /api/v1/admin/routes
npm run places:request -- GET /api/v1/admin/routes/ROUTE_ID
npm run places:request -- GET /api/v1/admin/routes/ROUTE_ID/estimates
npm run places:request -- PUT /api/v1/admin/routes/ROUTE_ID/stops '{"placeIds":["PLACE_ID_1","PLACE_ID_2"]}'
```

Metadata writes require cityId, title, shortDescription, description; optional imageUrl
is cleared when omitted. All fields are strict. City changes require an empty draft.
Membership accepts up to 50 unique same-city Place IDs. Drafts can be empty or use
unavailable Places. Unknown/cross-city references have indexed 422 issues. Published
routes must first be unpublished before metadata/membership writes or deletion.

Retained memberships keep their legacy stop IDs through reorder. A repeated identical
ordered list does not update rows or invalidate data. Removal deletes membership only,
not Place. Existing saved-plan stop references remain valid for retained memberships;
removed memberships are deliberately no longer part of that route.

Route DTOs embed current canonical Place fields and derive the category union on read,
in fixed category order. Reads use a repeatable snapshot; writes are serializable with
bounded retries, including serialization/deadlock errors originating from raw SQL locks.
Places are locked in sorted order before route rows, consistently with Place edits.
Safe Place edits propagate to both draft and published category unions without clearing
statistics. Draft-only routing edits clear legacy distance/time and refresh cost/count.

## Remaining integration work

Main auth, frontend, planner and database are still not switched. No POI provider is
integrated. The main API on4000 retains its RouteStop-based transport; new canonical
routing and publication are isolated on4050. Public route listing and a real provider
smoke check remain outstanding.

Routes without a valid persisted walking snapshot expose null statistics/geometry to
admins. Approximate values remain separate at `/estimates`. Imported legacy published
routes without verified paths remain hidden by the new public detail endpoint. Their
admin status reflects the copied legacy state; this is not complete contract conformance.

The old single-valued Route.category and RouteStop.category are compatibility fields;
canonical responses derive categories from Place.categoryIds. Legacy stops without a
Place link produce503 instead of being silently omitted. Production cutover requires
backfill and disabling or bridging all legacy writes.

## Verification

```bash
npm run typecheck:places
npm run test:places:api
npm run build
npm test
npm run typecheck
npm run lint
```

The 40 API tests use real HTTP and the isolated PostgreSQL DB, create unique test-owned
cities/accounts/Places/routes and remove only those fixtures afterwards. They do not
copy or modify main accounts, passwords, routes or Places. Generated preview Prisma
code is ignored by Git; recreate it using the migration verifier on a fresh checkout.

## Provider-backed walking preview (2026-11-26)

`POST /api/v1/admin/routes/:id/walking-preview` is authenticated, bodyless and rejects
query parameters. It reads a coherent snapshot of 2–50 ordered canonical Places,
then requests OpenRouteService `foot-walking/geojson`. Coordinates are sent to that
external provider only when this endpoint is explicitly called. Configure the secret
in the server process environment as `ORS_API_KEY`; never put it in client code or Git.
Restart `npm run places:dev` after configuring it, then call:

```sh
npm run places:request -- POST /api/v1/admin/routes/ROUTE_ID/walking-preview
```

The response contains `source`, provider-backed `geometry`, and `statistics`:
metres rounded up, walking minutes rounded up from seconds, sum of visit minutes,
walking + visit total, summed cost and stop count. The response is a calculation
snapshot, not persisted route state: concurrent subsequent edits can make it stale.
It does not publish a route or fill the ordinary route DTO's null geometry/statistics.
Unavailable Places are permitted here for draft diagnostics, not proof of publishability.
Missing key returns 503 `ROUTING_NOT_CONFIGURED`; upstream failures or malformed
results return 503 `ROUTING_UNAVAILABLE`. No straight-line fallback exists.
The provider URL is fixed, redirects are forbidden, response size is bounded and the
request has a ten-second timeout. Waypoint count/order and coordinate bounds are checked.

Verification: 49 tests (40 existing HTTP/DB, one new HTTP/DB, eight provider-adapter
checks using injected responses). A real provider request has **not** been verified;
no provider key was supplied. Provider documentation:
https://github.com/GIScience/openrouteservice/blob/main/docs/api-reference/endpoints/directions/requests-and-return-types.md

Next: validate a real service response, then add durable geometry/statistics with input
fingerprints and atomic publication checks. Do not publish using this diagnostic result
without rechecking current Place availability, route content and membership revision.

## Persisted walking paths and publication (2026-11-26)

Before starting the updated preview against an existing verified database:

```sh
npm run db:places:migrate
npm run places:dev
```

This migration command only accepts the verified local preview database, never the
main database. The additive `walkingSnapshot` JSONB column stores geometry, statistics,
provider and an input fingerprint together in a single transaction.

New endpoint: bodyless authenticated `POST /api/v1/admin/routes/:id/publish`.
Publication requires complete route text and 2–50 distinct, complete, available Places
in the same city. It reuses a valid stored calculation or calls the walking provider.
Provider calls happen outside database transactions. Before committing, Places and
Route are locked, current readiness and the input fingerprint are rechecked. Concurrent
routing changes return 409 ROUTE_CHANGED; no partial publication or snapshot is saved.
Errors leave the route unchanged. Repeated publication is a no-op.

Public `GET /api/v1/routes/:id` serves only published routes with a valid stored walking
snapshot and hides administrative Place fields. Legacy imported published routes without
verified paths remain unavailable through this new endpoint. No public list is added yet.
Unpublish hides the route and retains a valid snapshot for reuse. Changes to ordered
membership or draft Place routing fields clear the snapshot; safe content/category edits
preserve it. Ordinary route details now return valid persisted geometry/statistics when
present, rather than always null. The walking-preview endpoint still does not persist.

58 preview tests pass (50 HTTP/DB + eight adapter checks), including stale-result races,
provider failure, idempotence, public visibility and persisted calculation invalidation.
Typecheck and lint pass. Real provider smoke testing still requires ORS_API_KEY;
publication tests inject a deterministic provider and do not validate real walking paths.
Main API4000, client8081 and the main database remain unchanged.

## Local provider key setup

The preview now loads `server/.env.places-preview` at startup. Existing process
variables take precedence. Put `ORS_API_KEY=your_key` in that ignored local file and
restart `npm run places:dev`. Never send the key in chat or commit it. Obtain/copy it
from https://account.heigit.org/ (API Key, Copy). The provider endpoint is now
https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson according
to the official API migration announcement. The retired api.openrouteservice.org
host is not used. Startup reports only whether a key is configured, never its value.

## Verified live provider

2026-11-26: real foot-walking request succeeded for Dzielnica Cesarska (5 stops,
1488m, 18 walking +105 visit =123 minutes,131 geometry points). No route was published
or modified. Summary is in docs/integration/walking-live-verification.json. Repeat with
`node --import tsx scripts/places-preview/smoke-walking.ts` from server; coordinates
are sent to OpenRouteService, credentials are never printed. Earlier statements that
live testing was outstanding describe the previous stages and are superseded here.

## Public canonical route list (latest)

GET /api/v1/routes is anonymous and returns compact summaries in a data envelope,
sorted by title then ID. Only optional cityId is supported. Unknown city ->200 empty
list; unknown/repeated/nested/empty parameters ->400. Lists omit description, stops,
geometry and admin fields. Detail and list share readiness/snapshot visibility rules:
draft, incomplete, stale and legacy published records without verified paths are hidden.
Stored visit/cost totals must match current canonical Places. Unpublish immediately
removes the route from both endpoints. Earlier notes about no public list are superseded.

63 preview tests pass (55 HTTP/DB +8 provider adapter), with typecheck and lint.
Main API/client have not switched. With no reviewed and published preview routes,
GET http://127.0.0.1:4050/api/v1/routes correctly returns {"data":[]}.

## Food import and time-aware generation

For an existing preview, apply `npm run db:places:migrate`; do not rerun the verifier
unless you intend to create and select a fresh database. OSM import, review commands,
required Python 3, ORS configuration and a copyable timed request are documented in
[OSM food import](../../../docs/integration/osm-food-import.md).

`GET /api/v1/admin/places/:id/source` returns provenance with preview admin authorization.
`POST /api/v1/route-generator` accepts optional `startAt` with an explicit UTC offset.
At most one meal and one coffee break are allowed; neither is mandatory. The bounded
preview supports 40 candidates and at most six walking calculations. Requests without
startAt do not check opening hours. Restart this server after backend edits.

## Administrative venue planning

Imported OSM food Places support GET/PATCH `/api/v1/admin/places/:id/planning` for
budget, visit duration, meal/coffee role and opening schedule. Preview-admin only;
requires a review note and blocks edits while dependent routes are published.
See [request examples and validation](PLANNING.md). Client/main API are unchanged.

History branch requires expectedRevision on planning PATCH and exposes paginated admin
history. See PLANNING.md. It is based on updated main plus the administrative API branch;
the isolated schema includes the main Session model for fresh-migration compatibility.

## Preparing reviewed venue transfer

`npm run places:transfer:plan` compares the ten reviewed OSM venues with local main
without writes. `npm run places:transfer:rehearse` writes only to a disposable rehearsal
DB, checks duplicate handling and retained history, and cleans it up. Neither command
can apply a transfer to main. A separately authorized `places:transfer:apply-local`
operation makes a backup and writes only to local citywalk; see the same transfer guide. See [comparison and migration prerequisites](../../../docs/integration/reviewed-food-transfer.md).
