## Problem and resulting behavior

Administrators currently have to count diagnostic Place and sequence records by
hand. Add `data.summary` to successful and failed responses from
`POST /api/v1/admin/route-generator/diagnostics`.

The summary counts inspected Places, Places with initial reasons, recorded and
rejected sequences, reason frequencies and final selected stops. It distinguishes
an uninspected catalogue from an inspected empty city. A reason counts once per
Place/sequence; overlapping reasons do not inflate the number of excluded Places.
Provider calls and untested routes are not presented as recorded attempts.

## Scope

- Administrator response only; existing authentication and no-store behavior retained.
- Client, public generator responses and generation algorithm unchanged.
- No additional database queries or walking-provider requests.
- No migrations, dependencies, credentials or generated reports added.
- Based on `main` after #17; independent of catalogue-quality PR #16.

## Validation

- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 115 tests passed during implementation.
- Three focused summary tests rechecked during PR preparation.
- HTTP tests verify successful/failed response summaries and no summary in public generation.
- Formatting and `git diff --check` passed.

The reason maps describe only the bounded trace. Counts for different reasons can
overlap and must not be summed to infer a unique excluded-Place count. A failed
provider call can occur before any sequence record exists.
