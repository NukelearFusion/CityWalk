# Backend readiness check

From `server`, after installing dependencies and generating the Prisma client
(`npm run build`):

```sh
npm run backend:check
npm run backend:check -- --preview
```

This is an operator CLI, not a public health endpoint. Existing `/health`, public
API responses and the client are unchanged. No authentication tokens are created.

## Connection and settings

The default checks the backend selected by `DATABASE_URL` in the process
environment or, if absent, `apps/api/.env`. Only PostgreSQL URLs are accepted.
The walking key comes from the process environment or that same file. Run the
command in the environment you intend to check; no database URL, password, key,
host or database name is printed. The database is never created or migrated.

`--preview` checks the existing verified local preview through the same connection
guards used by `places:dev`. Its walking setting is read from the process
environment or `.env.places-preview`, matching preview startup. This mode does not
select or change the main database and requires the existing verification report.

The check uses its own short-lived Prisma connection, with three-second connection
and pool waits and a five-second repeatable-read transaction. Every database read
is inside `SET TRANSACTION READ ONLY`; the connection is closed afterwards. It
never imports venues, updates accounts, applies migrations, repairs migration
history or calls the walking provider.

## Report and exit codes

Use npm's silent mode when saving JSON:

```sh
npm run --silent backend:check > /tmp/citywalk-readiness.json
```

Exit code 0 means the configured checks passed. Exit code 1 means something is
missing or could not be checked; inspect the JSON rather than assuming a crash.
Configuration/argument/file problems return `CONFIGURATION_CHECK_FAILED` with a
safe message. An empty migration manifest also fails this check before any
database inspection, rather than producing a false ready result. Database/inspection failures return `DATABASE_CHECK_FAILED` without
underlying connection errors or credentials.

The report includes:

- `database`: reachability via SELECT 1. If this succeeds but later inspection
  fails, it remains reachable and schema/migrations are marked not checked.
- `schema`: required public tables and scalar/enum column names derived from the
  generated Places Prisma model, including auth, routes and planning history.
  Missing tables and columns are listed; no row content is returned.
- `migrations`: expected migration directories and SHA-256 file checksums compared
  with successful, non-rolled-back `_prisma_migrations` entries. Pending, unfinished
  and modified migrations are reported separately. Missing/incomplete history is
  never treated as proof that migrations ran. Rolled-back records do not count as
  applied or unresolved failures.
- `routing`: whether the walking key is configured; `connectivity` is always
  `not_checked`. The command does not prove that the key is valid, quota remains,
  or the provider will respond. No external routing request is made.
- `capabilities.catalogue`: database/schema/migration checks passed.
- `capabilities.routeGeneration`: those checks passed and a walking key is set.

Additional successful migrations not known to this checkout are listed in
`additionalApplied` and do not alone block readiness. The schema check verifies
presence, not data types, indexes, constraints, permissions, dataset quality or
complete drift. `ready` is a bounded configuration check, not an end-to-end route
smoke test or a guarantee of application/provider availability.

Missing walking configuration makes overall status `not_ready` and exits 1 even
when `capabilities.catalogue` is true. Read-only catalogue operations may still
work. Fix settings through the normal backend configuration process, then restart
that backend and re-run the check. The command itself changes no settings.

## Configure main-backend walking routes

The main backend needs `ORS_API_KEY` in `apps/api/.env` or its process/hosting
settings. The tracked `.env.example` contains only an empty setting. Fill the
existing ignored configuration file; do not overwrite it with the template when
it already contains database, signing or mail settings. A key configured for the
separate preview is not automatically used by the main backend.

From `server`, run `npm run backend:check` after setting the key. If the database,
schema and migration checks pass, a non-empty key makes the configuration ready.
Restart an already running main backend to load changed settings. To start it,
use `npm run dev`. The check itself neither starts nor restarts a server.

Configuration readiness alone does not verify the provider. A controlled HTTP
request to `/api/v1/route-generator` using existing available Places is the next
check. It sends venue coordinates to the configured walking service and consumes
provider quota; the generator can make up to six provider calculations per
request. A failed request should be investigated through the existing
administrator diagnostics before repeated retries.

## Local verification snapshot

During the initial check, the local main database was reachable, its required schema
was present and expected migrations were current. Its main-backend walking key was
not configured, so catalogue readiness passed and route-generation readiness did
not. This does not imply the separate preview has the same routing configuration.

After configuring the existing local walking key, main readiness returned `ready`.
A temporary instance of the main HTTP app returned 200 for `/health` and for one
real-provider route: Pierogarnia Stary Młyn to Cacao Republika, two stops, 96 minutes
and 130 PLN, with requested start `2027-01-05T13:00:00+01:00`. Geometry and
request limits were checked. Stary Młyn remained
`unknown` for opening hours; Cacao Republika was `scheduled_open` for the supplied
start time. Public Place/route snapshots and planning-history count were unchanged.
The temporary server was stopped. This is local verification, not a hosted
production deployment or a guarantee of current venue/provider availability.

## Tests

```sh
npm run typecheck:places
npm run lint
npm run test:places:api
```

Tests cover missing tables/columns, pending/failed/rolled-back/modified migrations,
manifest discovery, unreachable databases and sanitized errors, missing history,
inspection failure after a successful connection, and read-only inspection of the
existing migrated preview with configured and missing walking settings.
