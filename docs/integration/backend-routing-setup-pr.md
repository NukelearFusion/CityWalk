## Problem and resulting behavior

The main backend uses ORS_API_KEY for real walking routes, but apps/api/.env.example
did not list that setting. A key configured in the separate local preview was
therefore easy to mistake for main-backend configuration.

Add one empty ORS_API_KEY entry to the example and document where to set it for
main, how to re-run backend:check, restart the backend, and distinguish a configured
key from a successful real-provider calculation.

## Scope

- Backend environment template and operator documentation only.
- Client, application logic, API responses and database unchanged.
- No real keys, ignored settings, generated verification reports or dependencies included.
- Document provider-coordinate transmission and the existing six-call generation limit.

## Validation

- Template verified to contain exactly one empty ORS_API_KEY entry.
- Formatting and git diff --check passed.
- During local setup: build, 88 unit tests and 139 Places API tests passed.
- Readiness returned ready after configuring the existing local key.
- A temporary main HTTP app returned 200 for health and real-provider generation:
  Stary Młyn to Cacao Republika, two stops, 96 minutes, 130 PLN; requested start
  2027-01-05T13:00:00+01:00. Geometry and limits verified, data unchanged.
- Stary Młyn hours remained unknown; Cacao Republika was scheduled_open for that
  supplied start. This is a local snapshot, not a production deployment or a
  guarantee of current venue/provider availability.

No new runtime changes were made, so the real-provider request was not repeated
for this documentation-only PR preparation. Based on main after #22.
