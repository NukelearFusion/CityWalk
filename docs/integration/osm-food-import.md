# OSM food import and timed routes — backend preview

## Scope

This change is isolated to the Places preview API on `127.0.0.1:4050` and its
`citywalk_places_preview_<digits>` database. The main API (4000), main Prisma schema,
main database and client are unchanged. No imports run automatically at startup or CI.

The local 2026-12-10 snapshot contains 131 named OSM node businesses in central Poznań:
34 cafes and 97 restaurants. Ten are manually reviewed and enabled; 121 remain disabled.
These are local DB contents, not records bundled in Git or a full-city catalogue.
Current upstream snapshots can change. Reviews are based on stable OSM identities.

## Setup and restart

Run commands from the **server folder of this checkout**, not another Downloads copy.
Requires Node 24.11+, Docker PostgreSQL on 5433, Python 3 (stdlib XML parser), npm dependencies,
a seeded main development database, and `apps/api/.env` configured as in server README.

```sh
npm ci
npm run build
# FIRST TIME ONLY: creates and selects a fresh isolated database and generates its client.
npm run db:places:verify
# Existing preview: apply pending migrations without replacing its catalogue.
npm run db:places:migrate
npm run typecheck:places
```

Do not rerun `db:places:verify` to restart: it creates a fresh catalogue and changes the
ignored verification report. API selects the DB from `docs/integration/places-verification.json`.
The connection helper rejects main, remote and rollback databases.

Set `ORS_API_KEY` in ignored `server/.env.places-preview` (never commit credentials).
The key is needed for real walking generation; regression tests use injected providers.

```sh
npm run places:dev
```

Keep the terminal running. To load backend edits, Ctrl+C then run the same command.
If 4050 is busy, stop the old preview in its own terminal; do not launch a second copy.
Local admin token is generated into ignored `.env.places-preview-token`, expires in
15 minutes and is never printed. Inspect with `npm run places:request -- GET /api/v1/admin/places`.

## Import and review

The working one-off source is official OSM Map API XML for a fixed small centre bbox.
This API is not used to crawl the whole city. The adapter retains named cafe/restaurant
nodes inside the exact bbox, filters explicitly different cities, rejects DTD/entities,
caps XML at 10MB, and discards editor/user fields. Ways/relations are not imported here.

```sh
curl --fail --max-time 45 'https://api.openstreetmap.org/api/0.6/map?bbox=16.928,52.405,16.938,52.411' -o /tmp/poznan-centre.osm
npm run places:import:food -- --osm-map-file /tmp/poznan-centre.osm
npm run places:review:food
npm run places:review:hours
```

The review manifests expect all ten known identities; a missing identity fails the
transaction instead of partially enabling venues. Review-food refuses route-linked
Places. Review-hours explicitly replaces the manifest's schedule (including exceptions);
reconcile any later manual exceptions before rerunning it.

Overpass remains an optional alternative: `npm run places:import:food` or
`npm run places:import:food -- --file /absolute/path/overpass.json`. The fixed query in
osm-food.ts requires one real Poznań administrative boundary. During initial attempts
Overpass was unavailable; the centre XML path succeeded. Provider errors never become
an empty successful import. JSON responses are bounded to 10MB and 45 seconds.

All rows validate before transactional writes. New Places are unavailable; cost/time
zeroes are required-column placeholders marked unknown, not free/zero-duration claims.
Reimport updates only source metadata, preserving curated fields, roles and hours.
Provider+OSM type/ID prevents exact duplicates; physical node/way duplicates still need
manual review. Missing upstream records are not deleted or disabled automatically.
Authenticated `GET /api/v1/admin/places/:id/source` exposes provenance; public Place DTOs
omit it. No arbitrary URL import or provider secret is exposed through HTTP.

## Reviewed catalogue

Budgets are PLN per person and durations are editorial planning estimates, not quotes,
measured service times or booking guarantees. Review provenance stores sources/assumptions.

| Venue             | Allowance | Minutes | Role   |
| ----------------- | --------: | ------: | ------ |
| Weranda Caffe     |        80 |      60 | meal   |
| Zielona Weranda   |        85 |      60 | meal   |
| Stary Młyn        |        80 |      60 | meal   |
| Wedel Stary Rynek |        50 |      35 | coffee |
| Brovaria          |       110 |      60 | meal   |
| Cacao Republika   |        50 |      35 | coffee |
| Ratuszova         |       140 |      75 | meal   |
| Bazar 1838        |       120 |      75 | meal   |
| Frontiera         |        65 |      45 | meal   |
| Lavenda Wodna     |        85 |      60 | meal   |

Current prices unverified for Wedel, Brovaria, Cacao, Ratuszova and Lavenda; they are
explicitly marked editorial_estimate_price_unverified. Other allowances are menu-informed,
still estimates; delivery prices, premium dishes and service charges may differ.

## Opening hours checked 2026-12-10

Eight full weekly schedules confirmed; two remain explicitly unknown. Monday-first,
Europe/Warsaw. These describe regular published service, not live open-now status.

| Venue              | Published regular schedule used                             | Official source                                            |
| ------------------ | ----------------------------------------------------------- | ---------------------------------------------------------- |
| Weranda Caffe      | Mon 10–20; Tue–Thu 09–22; Fri–Sat 09–23; Sun 09–20          | https://werandafamily.com/pl/restaurant/weranda-caffe      |
| Zielona Weranda    | Mon–Thu 12–22; Fri 12–23; Sat 10–23; Sun 10–21              | https://werandafamily.com/pl/restaurant/weranda-zielona    |
| Stary Młyn         | Unknown closing time; only daily opening 11:03 published    | https://www.pierogarnie.com/restauracje/stary-mlyn-poznan/ |
| Wedel Stary Rynek  | Mon–Thu 10–22; Fri–Sat 10–23; Sun 10–21                     | https://wedelpijalnie.pl/menu-w-dostawie                   |
| Cacao Republika    | Mon closed; Tue–Sun 12–21                                   | https://cacaorepublika.pl/kontakt/                         |
| Brovaria (kitchen) | Mon–Thu 14–22; Fri 13–23; Sat 12–23; Sun 12–19              | https://brovaria.pl/restauracja/menu/                      |
| Ratuszova          | Mon–Sat 12–22; Sun 12–20                                    | https://ratuszova.pl/kontakt/                              |
| Bazar 1838         | Mon closed; Tue–Sat 12–22; Sun 12–19                        | https://bazar1838.pl/kontakt/                              |
| Frontiera          | Unknown: confirmed dine-in hours not found on official site | https://www.frontiera.pl/                                  |
| Lavenda Wodna      | Mon–Sat 08–22; Sun 08–20                                    | https://lavendapoznan.pl/lavenda-ul-wodna/                 |

## Timed generation

Replace CITY_ID with Poznań's ID from `GET /api/v1/cities` on this preview. No auth needed.

```sh
curl --fail-with-body http://127.0.0.1:4050/api/v1/route-generator \
  -H 'Content-Type: application/json' \
  -d '{"cityId":"CITY_ID","categoryIds":["food","sightseeing"],"budgetPln":200,"maxMinutes":180,"walkingIntensity":"low","excludePlaceIds":[],"startAt":"2026-12-15T13:00:00+01:00"}'
```

Optional startAt requires ISO date-time with Z or explicit offset. Start means arrival
at first stop, not travel from the user's current location. No waiting before opening.
Without startAt, existing behaviour remains and no schedule claim is made.

Timed response adds schedule with timezone, UTC arrival/departure per stop, assumptions,
and openingStatus scheduled_open/unknown. Entire visits must fit opening intervals.
Known closed visits are rejected; unknown hours remain eligible and explicitly unknown.
At most one meal and one coffee stop are allowed (neither mandatory). Unclassified food
counts as a meal; mixed-category food cannot bypass the rule. Budget, elapsed time,
distance and exclusions still apply. Search is bounded to 40 candidates, six provider
calls and eight stops. Bounded-search exhaustion returns 503, not false infeasibility.

ORS provides actual per-leg durations, conservatively rounded up. Timed generation
returns 503 if these are missing; it never distributes total walking time equally.
Concurrent Place/role/schedule edits invalidate results. Existing stored routes are
not rewritten, and generation persists nothing.

Holiday/temporary changes and last-order cutoffs are not comprehensively verified.
Date-specific exceptions are supported but none are asserted in this first manifest.
Wedel holiday hours lack a clear year, so no year was guessed. Brovaria uses kitchen
hours; Lavenda venue hours include breakfast, not main-menu availability before 13:00.

## Validation and PR limits

```sh
npm run build
npm run typecheck
npm run lint
npm test
npm run db:places:migrate
npm run typecheck:places
npm run test:places:api
```

CI creates disposable PostgreSQL, verifies fresh migrations/schema/rollback, then runs
preview regression tests without external provider keys or live OSM requests. Local
repeated migrate deploy should report no pending migrations. Fresh verifier execution
must use a disposable setup or preserve the operator's selected report/database.

Test coverage includes idempotent imports, rejected partial data, provenance auth,
meal/coffee constraints, missing/closed schedules, overnight/Sunday transitions, DST,
per-leg timing, concurrent edits and preservation of curation across refreshes.

## Source attribution

© OpenStreetMap contributors — https://www.openstreetmap.org/copyright (ODbL-1.0).
Source metadata retains attribution and per-object URLs. Review downstream attribution
and database-sharing requirements before public publication; no client attribution UI
is introduced here. Official API reference:
https://wiki.openstreetmap.org/wiki/API_v0.6#Retrieving_map_data_by_bounding_box:_GET_/api/0.6/map
