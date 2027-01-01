## Problem and behavior

When generation fails, administrators cannot tell whether the catalogue, requested
limits, opening hours or walking provider caused the failure. Add
`POST /api/v1/admin/route-generator/diagnostics`, accepting the same strict body as
the public generator and running the same algorithm with an optional bounded trace.

The report identifies initial Place exclusions, rejected pair/extension attempts,
schedule checks, provider call counts and the terminal failure reason. Valid
requests return a diagnostic success/failure outcome; authentication, validation,
rate limiting and unexpected internal errors retain their ordinary HTTP statuses.

## Scope and safeguards

- Backend and documentation only. Public generation responses and the client are unchanged.
- Existing administrator authentication and `Cache-Control: no-store`; ten diagnostic requests per minute per IP.
- At most 1,000 city Places inspected, 40 eligible candidates searched, six walking calculations and eight selected stops.
- No route persistence, Place edits, planning-history writes, migrations or new dependencies.
- No tokens, user records, source metadata or upstream error bodies in reports.
- Walking calculations use the existing provider and quota. Bounded heuristic failure does not prove that every possible route is infeasible.

## Validation

- `npm run typecheck:places`
- `npm run lint`
- `npm run test:places:api`: 112 tests passed, including nine new diagnostic HTTP/DB tests.
- Formatting and `git diff --check`.

Coverage includes administrator protection, strict input validation, successful
selection without persistence/public diagnostic fields, all initial filters,
combined budget/time/food constraints, routed distance/time, closed/unknown hours,
provider failure, missing leg durations, search/candidate/catalogue capacity limits,
and concurrent Place changes. Existing public generator regression tests remain.

## Base

Based directly on `main` after #14. Independent of the pending catalogue-quality
PR #16; that PR's changes are not included.
