## Problem and resulting behavior

The main API's account guard requires a confirmed email, but its mounted Places
administrator guard did not apply that requirement. Require `emailVerifiedAt`
when Places is configured with the main/non-preview token issuer. An unverified
account now receives the existing 401 `UNAUTHORIZED` response before Place
administration, planning/history, diagnostics or catalogue-quality reporting.

## Scope

- Retain signature/issuer/audience/expiry, active-account, token invalidation,
  administrator-role and initial-password checks.
- Keep synthetic administrator access for the isolated `citywalk-places-preview`
  issuer. The exception is server configuration, not a request option or an
  unverified claim. Preview tokens remain invalid for the main backend.
- Preserve no-store authentication errors and their existing response format.
- Backend, tests and documentation only. Client, public routes, login/refresh
  contracts and token creation unchanged.
- No migrations, account updates, dependencies, credentials or generated reports.

## Validation

- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 128 tests passed during implementation.
- Four HTTP/PostgreSQL authentication tests rechecked during PR preparation.
- Formatting and `git diff --check` passed.

Coverage includes unverified main access across five administrative paths,
verified administrator access, regular users, disabled accounts, initial-password
restrictions, live email-verification and token-invalidation changes, and
preview/main issuer separation. Fixtures use temporary accounts and a random test key.

Based directly on `main` after #19. Existing main-backend administrators must
already satisfy the main API's confirmed-email requirement; this change removes
the mismatch between the two administrative guards.
