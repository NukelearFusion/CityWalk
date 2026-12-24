## Problem and behavior

Catalogue issues were only discovered while reviewing venues or generating routes.
Add `npm run places:quality` to produce a read-only JSON report for the local main
catalogue, with `-- --preview` for the verified preview database.

The report flags possible duplicates by source identity or normalized name within
200 metres in the same city, missing/invalid budgets and visit durations, zero
food budgets, and unknown/invalid food opening schedules. It distinguishes active
venues from inactive imports; free attractions remain valid. Findings never
trigger automatic edits, merges or deletion.

## Scope and safeguards

- Backend scripts, tests and documentation only; client and API contracts unchanged.
- Read-only repeatable-read database transaction; local connection guard retained.
- No migrations, dependencies, credentials, database dumps or generated reports added.
- Duplicate matching is a review heuristic and uses pairwise comparisons for the current small catalogue.
- Exit code 0 permits findings; operational errors return non-zero.

## Validation

- `npm run typecheck:places` and `npm run lint` passed.
- `npm run test:places:api`: 107 tests passed, including four catalogue-quality tests.
- Formatting and `git diff --check` passed.
- Executed against both local main and verified preview databases.
- Main snapshot: 51 places, 10 available; no duplicate candidates or budget/duration issues.
  Eight unknown food schedules overall; two among available venues: Pierogarnia Stary Młyn and Frontiera.

## Review dependency

This branch builds on #14 (`feat/reviewed-food-transfer`), which supplies the
transfer helpers reused by the checker. Until #14 is merged, use that branch as
this PR's base so its changes are not reviewed twice. After #14 is merged, change
the base to `main` and verify the resulting diff and CI before merging this PR.
