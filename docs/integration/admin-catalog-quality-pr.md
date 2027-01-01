## Problem and resulting behavior

Catalogue quality checks currently require the local CLI. Add authenticated
`GET /api/v1/admin/catalog/quality?cityId=CITY_ID` so administrators can inspect
one city's catalogue through the running backend using the existing checker.

The report includes city identity, generation time, summary counts, issue records
and possible duplicate pairs. Active and inactive Places are included; other
cities and legacy route stops are outside the report's scope.

## Scope and safeguards

- Backend, tests and documentation only. Client and public API responses unchanged.
- Reuses `inspectCatalog`; CLI rules and local connection guards remain unchanged.
- Existing active administrator bearer authentication and `Cache-Control: no-store`.
- Separate ten-requests-per-minute IP limit, after authentication.
- PostgreSQL read-only repeatable-read transaction; no Place, route or history writes.
- Maximum 500 Places per city; overflow returns 503 `CATALOG_CAPACITY_EXCEEDED` without a partial report.
- Required strict cityId query; unknown city returns 404, existing empty city returns zero counts.
- No source JSON, full schedules, users, history, credentials or database URLs exported.
- No migrations, dependencies or external provider calls.

Duplicate candidates are review hints, not automatic merges or proof of duplicate
businesses. Pairwise comparison is intentionally bounded to the current catalogue size.

## Validation

- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 124 tests passed during implementation.
- Five HTTP/PostgreSQL tests rechecked during PR preparation: administrator access,
  strict queries and unknown/empty cities, city isolation and rule results,
  unchanged data/provenance/history, capacity overflow and request rate limit.
- Formatting and `git diff --check` passed.

Based directly on `main` after #16. No unrelated feature changes included.
