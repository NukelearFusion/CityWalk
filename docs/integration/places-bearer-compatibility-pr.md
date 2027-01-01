## Problem and resulting behavior

The main API accepts case-insensitive Bearer schemes, but Places administration
required the exact `Bearer` spelling. Valid main or isolated-preview credentials
sent as `bearer`, `BEARER` or mixed case therefore received 401.

Parse one Bearer access token without regard to scheme case. Preserve the token's
exact bytes for verification, accept one or more separating spaces, and reject
missing credentials, unsupported schemes, embedded whitespace or extra credentials.

## Scope

- Places administrator middleware, HTTP regression tests and documentation only.
- Existing signature, issuer, audience, expiry, email verification, account,
  administrator-role and initial-password checks retained.
- Isolated preview/main issuer separation retained.
- Authentication error formats and `Cache-Control: no-store` unchanged.
- Client, public routes, login/refresh contracts and token creation unchanged.
- No migrations, dependencies, account updates, credentials or generated reports.

## Validation

- New regression tests reproduced the valid lowercase-header rejection before the fix.
- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 131 tests passed during implementation.
- Seven authentication HTTP/PostgreSQL tests rechecked during PR preparation.
- Formatting and `git diff --check` passed.

Coverage includes valid scheme-case variants for main/preview, malformed headers,
regular/unverified/disabled/initial-password accounts and issuer separation.
Based directly on `main` after #20.
