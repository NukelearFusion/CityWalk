> Stan integracji 2026-11-22: opis poniżej dotyczy obecnego serwera Express/Prisma,
> nie pełnej realizacji nowego kontraktu Trasa. Zobacz `../docs/handoff/backend-api-handoff.md`
> oraz `../docs/integration/next-steps.md`. Przykład NestJS znajduje się poza workspaces,
> w `../examples/nestjs-users`; nie używa bazy CityWalk.

# CityWalk — API

Serwer REST dla aplikacji z trasami spacerowymi po miastach. Monorepo npm:

```
apps/api/         # Express 5 + Prisma + PostgreSQL
packages/shared/  # schematy Zod, typy DTO, stałe i obliczenia geograficzne
```

Aplikacja (Android, iOS, web) znajduje się w katalogu `../client`.

## Wymagania

- Node.js 24.11+ (zalecana wersja dla testów z `--experimental-strip-types`)
- Docker Desktop (baza PostgreSQL 16 z `docker-compose.yml`)

## Uruchomienie lokalne

```bash
npm install
cp apps/api/.env.example apps/api/.env   # i ustaw własny JWT_SECRET
npm run db:up                            # PostgreSQL na porcie 5433
npm run db:migrate                       # migracje
npm run db:seed                          # administrator + 3 miasta z trasami
npm run dev                              # API na http://localhost:4000
```

Sprawdzenie: `http://localhost:4000/health` zwraca `{"status":"ok"}`.

Bez skonfigurowanego SMTP kody logowania administratora są wypisywane w konsoli serwera.
Konto administratora z seeda wymaga zmiany hasła przy pierwszym logowaniu.

## Endpointy

Publiczne (`/api/v1`):

| Metoda | Ścieżka               | Opis                                                      |
| ------ | --------------------- | --------------------------------------------------------- |
| GET    | `/cities`             | lista miast z liczbą opublikowanych tras                  |
| GET    | `/cities/:slug`       | jedno miasto                                              |
| GET    | `/routes`             | trasy: `q`, `city`, `category`, czas, dystans, sortowanie |
| GET    | `/routes/featured`    | trasy polecane na stronę główną                           |
| GET    | `/routes/:slug`       | szczegóły trasy z punktami i zdjęciami                    |
| POST   | `/auth/register`      | rejestracja podróżnika                                    |
| POST   | `/auth/login`         | logowanie (administrator: drugi krok kodem e-mail)        |
| GET    | `/auth/me`            | bieżące konto                                             |
| PUT    | `/favorites/:routeId` | dodanie trasy do ulubionych                               |
| DELETE | `/favorites/:routeId` | usunięcie z ulubionych                                    |

Administracyjne: `/api/v1/admin/cities`, `/admin/routes` (wraz z punktami trasy, publikacją i zmianą kolejności), `/admin/admins`.

Przesyłanie zdjęć (wymagania 4.1.32–4.1.33) nie jest jeszcze zaimplementowane, choć zależności `multer` i `cloudinary` są już dodane.

## Kontrola jakości

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

## Revised MVP: categories (2026-11-25)

`GET /api/v1/categories` returns `{data: [...]}` with `sightseeing`, `food`,
`entertainment`, `nature` and Polish display names in that order. No authentication,
query parameters or nonempty request body. Other endpoints remain legacy until
the coordinated migration; see `../docs/integration/screen-contract-review.md`.

Tests use the installed tsx loader: `npm test` (no additional dependency).

### City list envelope migration

`GET /api/v1/cities` now returns `{data: CityDto[]}`, sorted by name and ID.
Deploy together with the updated client fetchCities. Legacy CityDto fields and
`GET /cities/:slug` remain for existing screens; full OpenAPI City migration is pending.

### Route list envelope migration (2026-11-26)

`GET /api/v1/routes` returns `{data: RouteSummaryDto[]}` in one unpaginated request.
Deploy with the matching client fetchRoutes. `page`, `limit` and unknown query fields
return 400. Existing Explore filters are temporarily retained; route summary fields,
featured/favorites and detail responses are still legacy and not fully OpenAPI-conformant.

### Current public route query (2026-11-26)

`GET /api/v1/routes` accepts only optional `cityId`. Results use `{data}`, no pagination,
ordered by name then ID. Old q/city/category/duration/distance/sort/page/limit parameters
now return 400. Deploy API and client together. Earlier endpoint descriptions above
are historical for this operation; route details and other legacy operations remain.

### Route details by ID (2026-11-26)

`GET /api/v1/routes/:identifier` returns `{data: RouteDetailDto}`. ID lookup takes
precedence; legacy published slug bookmarks are accepted if no such ID exists.
Draft IDs return 404. Deploy with the updated client fetchRoute/RouteRow.
Fields still follow legacy RouteDetailDto pending the Places/statistics migration.

### Timing consistency (2026-11-26)

Route stats now include walkingDurationMinutes, visitDurationMinutes and
totalDurationMinutes; durationMinutes remains the total alias. Existing stored
duration values are ignored by the DTO mapper in favour of actual stop metadata.
Stop edits and future seed runs persist corrected totals. No schema migration is required.
Walking/distance remain straight-line estimates, not walking-provider results.

### Place migration preview (2026-11-26)

The candidate lives in `apps/api/prisma/places-preview`, outside the active Prisma
schema and migration history. `npm run db:places:verify` rehearses it on fresh local
test databases using only public content, and verifies rollback and source preservation.
It does not migrate the running API database. See `../docs/integration/places-migration-plan.md`.

### Isolated Places API (2026-11-26)

`npm run places:dev` starts the local preview on 127.0.0.1:4050 using only a verified
preview DB. `npm run places:request -- GET /api/v1/admin/places` inspects it with the
ignored short-lived local token. `npm run test:places:api` runs the real HTTP/DB regression suite.
See `scripts/places-preview/README.md` for prerequisites and limits. Main API stays on 4000.

### OSM food import and timed generator (2026-12-10)

Backend-only preview additions: OSM provenance, curated meal/coffee roles and weekly
opening hours. Import never targets the main CityWalk database. See
[setup, source limitations and timed API example](../docs/integration/osm-food-import.md).
Existing preview: run `npm run db:places:migrate`, then restart `npm run places:dev`.
Fresh preview: follow the linked setup; do not recreate an existing catalogue by accident.

### Catalogue quality

`npm run places:quality` produces a read-only JSON report for the local main
catalogue; add `-- --preview` to inspect the verified preview instead. It flags
possible duplicates, unknown/invalid food opening schedules, and missing/invalid
budget or visit duration. See [usage and interpretation](../docs/integration/catalog-quality.md).

### Administrative generator diagnostics

`POST /api/v1/admin/route-generator/diagnostics` runs the existing generator and
reports initial Place exclusions and failed pair/routing attempts. Administrator
authentication is required; public responses and the client are unchanged. See
[request example, reason codes and limits](../docs/integration/generator-diagnostics.md).

### Administrative catalogue quality API

Administrators can also read the city-scoped catalogue report through
`GET /api/v1/admin/catalog/quality?cityId=CITY_ID`. It uses the same checks as
`places:quality`, with authentication, no-store responses and bounded city size.
See [HTTP report usage and limits](../docs/integration/catalog-quality.md#administrator-http-report).

### Places administrator authentication

In the main backend, Places administration requires a confirmed email address,
matching the main API account guard. Isolated preview test accounts retain their
separate local-token behavior. See [authentication modes and tests](../docs/integration/places-admin-auth.md).
Places accepts the Bearer scheme without case sensitivity, while retaining strict
single-token parsing and all account/token checks.

### Backend readiness

`npm run backend:check` reports database reachability, required table/column
presence, migration history/checksums and walking-provider configuration. Add
`-- --preview` to inspect the verified local preview instead. It is read-only and
makes no external routing calls. See [settings, exit codes and limitations](../docs/integration/backend-readiness.md).
