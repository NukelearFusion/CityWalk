## Problem and resulting behavior

A healthy database connection alone does not establish that the current backend
has its required schema, applied migrations and walking configuration. Add the
operator command `npm run backend:check`, with `-- --preview` for the existing
verified local preview.

The JSON report checks database reachability, required public tables/columns,
Prisma migration history and file checksums, and walking-key configuration. It
separates catalogue readiness from route-generation readiness. Exit code 0 means
the configured checks passed; missing settings or failed checks return 1.

## Scope and safeguards

- Backend CLI, tests and documentation only. Client, public responses and `/health` unchanged.
- Short-lived connection and read-only repeatable-read inspection with bounded waits.
- No database creation, migration application, data/account/history writes or configuration edits.
- No external walking/source requests, new dependencies or authentication tokens.
- Safe JSON errors; no connection URL, credentials, walking key or row contents printed.
- Empty migration manifests fail before database inspection, preventing false readiness.
- Main configuration uses environment variables or apps/api/.env. Preview retains its existing database guards and separate settings.

Routing configuration is not provider connectivity, key validity or quota. Schema
checks cover table/column presence, not full drift or constraints. Additional
successful migrations are listed but do not alone block readiness. See the linked
operator documentation for report semantics and limitations.

## Validation

- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 139 tests passed, including eight readiness tests.
- CLI exercised against local main and verified preview. Both have reachable databases,
  expected schema and current migrations; this checkout has no walking key configured.
- CLI smoke checks verified exit code 1 and sanitized JSON for invalid arguments and an unavailable database.
- Formatting and `git diff --check` passed.

Based directly on `main` after #21. No generated reports or local settings included.
