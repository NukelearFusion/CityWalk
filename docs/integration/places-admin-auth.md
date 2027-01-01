# Places administrator authentication and main API parity

The main backend passes its access-token issuer (`citywalk-access`) and signing
key to `createPlacesApp` in `apps/api/src/modules/places/load.ts`. Its Places
administrator guard now requires a confirmed email address, matching the main
`requireAuth` middleware. This applies to every endpoint using that guard,
including Place planning/history, generator diagnostics and catalogue-quality
reports.

For tokens from a non-preview issuer, a missing `emailVerifiedAt` returns the
existing 401 `UNAUTHORIZED` response, with `Cache-Control: no-store`. The account
is fetched for every request, so changing email verification, activity, role or
`tokensValidFrom` takes effect on subsequent requests. Valid access tokens alone
do not replace account checks.

Existing checks remain: valid issuer/audience/signature and token expiry, an active
account, the issue time compared with `tokensValidFrom`, ADMIN/SUPER_ADMIN role,
and no pending initial-password change. Ordinary verified users and administrators
with an initial password receive 403. No email addresses, token contents or account
records are returned in authentication errors.

The isolated local preview retains the `citywalk-places-preview` issuer and
synthetic administrator accounts used by `places:dev` and HTTP test fixtures.
Those accounts do not require a confirmed address. Its tokens are not accepted
by the main backend, and main access tokens are not accepted by the preview.
This exception is selected by server configuration, not by an HTTP parameter or
an unverified token claim.

There are no migrations or account updates in this change. Public routes, the
client, login/refresh contracts and token creation are unchanged. Existing
main-backend administrators must already satisfy the main API's confirmed-email
requirement; the change removes the difference between its two admin guards.

## Verification

```sh
npm run typecheck:places
npm run lint
npm run test:places:api
```

HTTP/PostgreSQL tests use temporary accounts and a random test signing key. They
cover unverified main access across five administrator paths, verified admin
access, regular users, disabled accounts, initial-password restrictions, live
verification/token invalidation checks, and preview/main issuer separation.

## Authorization header compatibility

Places administration accepts the Bearer scheme without case sensitivity,
matching the main API's handling of scheme case. `Bearer`, `bearer`, `BEARER` and
mixed-case spellings all authenticate the same single access token. The parser
accepts one or more spaces between the scheme and token and rejects missing
credentials, unsupported schemes, whitespace inside the token and extra credentials.

This normalizes only the scheme, not the token: the exact token is still verified
against the configured signing key, issuer, audience and expiry before account
checks. It does not introduce cookie, query-string or body authentication. Existing
main email verification and administrator restrictions, and isolated-preview
issuer separation remain in force. Authentication failures retain the existing
401 response and `Cache-Control: no-store`; a verified non-administrator with a
valid token still receives 403 regardless of scheme case.

Regression HTTP tests first reproduce the lowercase-header rejection, then cover
valid case variants for main/preview, malformed headers, account restrictions and
issuer separation. Public routes and response formats are unchanged.
