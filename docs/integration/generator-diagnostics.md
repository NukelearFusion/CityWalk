# Administrative generator diagnostics

`POST /api/v1/admin/route-generator/diagnostics` accepts the same strict JSON body
as `POST /api/v1/route-generator`. It runs the same generator, with a bounded trace.
The client and the public endpoint's response and error formats are unchanged.
No database migration or new dependency is required.

## Local example

From `server`, restart `npm run places:dev` using this branch. The existing helper
reads the ignored local administrator token without printing it. Replace CITY_ID
with the city ID returned by the existing administrative Places listing:

```sh
npm run places:request -- POST /api/v1/admin/route-generator/diagnostics '{"cityId":"CITY_ID","categoryIds":["food","sightseeing"],"budgetPln":200,"maxMinutes":180,"walkingIntensity":"medium","startAt":"2026-12-29T13:00:00+01:00"}'
```

The main backend also mounts this endpoint when Places is enabled. Use its
existing administrator bearer-token authentication. The local preview helper is
only for port 4050 and requires an unexpired local preview token.

## Access, limits and safety

- Active ADMIN/SUPER_ADMIN account, valid bearer token and no pending password
  change are required, using the existing Places administrator middleware. In the
  main backend, the email must also be confirmed; local preview accounts use the
  separate preview issuer.
- Responses have `Cache-Control: no-store`; ordinary users receive 403 and missing
  or invalid credentials receive 401 before calculation.
- Additional limit: 10 diagnostic requests per minute per IP, after authentication;
  the existing application-wide limit also applies.
- At most 1,000 city Places are inspected, 40 eligible candidates are searched,
  six walking-provider calls are made and eight stops can be selected.
- Inspection and generation read data but do not save routes, change Places or
  append planning history. Routing still calls the configured walking provider
  and can consume its quota, with the same coordinate transmission as public generation.
- The report contains Place IDs and reason codes, not user records, tokens,
  upstream response bodies, source details, schedules or provider credentials.

## Report

Valid diagnostic requests return HTTP 200 with `data.outcome` equal to `success`
or `failed`. A failed calculation contains `failureReason` and `publicErrorCode`.
Authentication, invalid request bodies/queries, rate limits and unexpected internal
errors keep their ordinary HTTP error codes; internal errors are not disguised as
an infeasible route.

`places` lists city Place IDs and all applicable initial exclusion reasons:

| Code                  | Meaning                                 |
| --------------------- | --------------------------------------- |
| UNAVAILABLE           | Place is not available to the generator |
| CATEGORY_MISMATCH     | No requested category matches           |
| EXPLICITLY_EXCLUDED   | ID is in excludePlaceIds                |
| INDIVIDUAL_BUDGET     | This visit alone exceeds the budget     |
| INDIVIDUAL_VISIT_TIME | This visit alone exceeds maxMinutes     |
| INCOMPLETE_CONTENT    | Name, description or address is blank   |

A place may have several reasons. Empty reasons mean it passes the initial
filters, not that it was selected. Other cities are outside the inspected scope.

`attempts` lists candidate Place sequences, the pair/extension phase, and reasons:

| Code                | Meaning                                                  |
| ------------------- | -------------------------------------------------------- |
| FOOD_ROLE_LIMIT     | More than one meal or more than one coffee break         |
| COMBINED_BUDGET     | Combined visit cost exceeds the budget before routing    |
| COMBINED_VISIT_TIME | Combined visit duration exceeds the limit before routing |
| ROUTED_BUDGET       | Walking calculation reports a cost above budget          |
| ROUTED_TOTAL_TIME   | Total walking plus visits exceeds the time limit         |
| WALKING_DISTANCE    | Walking distance exceeds the intensity limit             |
| CLOSED_DURING_VISIT | At least one full visit does not fit its schedule        |

Where schedule checking ran, `openingChecks` lists each Place's `scheduled_open`,
`closed` or `unknown` status. Missing startAt skips schedule checks. Unknown hours
remain eligible, matching the public generator. When routing limits already fail,
schedule checking is skipped rather than claiming the venue was closed.

Pair budget/time/food failures are recorded once, since they are order-independent.
Routed attempts preserve direction. A passing pair/extension has empty reasons.
`selectedPlaceIds` appears only on success. `providerCalls`, `eligibleCandidates`
and `completeCandidates` describe this execution. On candidate overflow,
`eligibleCandidates` is capped at 41 (a lower bound); it is not a full SQL count.

## Failure reasons

| Code                             | Meaning                                                        |
| -------------------------------- | -------------------------------------------------------------- |
| CITY_NOT_SUPPORTED               | City ID is unknown                                             |
| DIAGNOSTIC_CAPACITY              | City has more than 1,000 Places; no partial inventory returned |
| CANDIDATE_CAPACITY               | More than 40 eligible candidates                               |
| INSUFFICIENT_COMPLETE_CANDIDATES | Fewer than two complete eligible Places                        |
| NO_COMPATIBLE_PAIR               | Every pair fails combined cost, time or food-role rules        |
| NO_FEASIBLE_TESTED_ROUTE         | No tested pair fits distance, total time or opening hours      |
| ROUTING_SEARCH_LIMIT             | Six routing calls exhausted before finding a feasible pair     |
| WALKING_PROVIDER_UNAVAILABLE     | Walking provider failed; upstream details withheld             |
| WALKING_LEG_TIMES_UNAVAILABLE    | Timed visit calculation lacks valid per-leg durations          |
| PLACES_CHANGED                   | Selected Place content changed while routing was calculated    |

The generator uses a bounded heuristic, not exhaustive optimisation. A failure is
not proof that no possible route exists. There is no requirement to include both
a meal and coffee; the rule limits each to at most one. Unknown food roles
count as meals. Some feasible candidates may never be attempted because of search,
stop or greedy-extension limits. Diagnostic results can differ between executions
when provider data or catalogue content changes.

## Verification

```sh
npm run typecheck:places
npm run lint
npm run test:places:api
```

HTTP/DB tests cover administrator protection, strict validation, success and public
response separation, initial filters, pair constraints, routed distance/time,
opening hours, provider failure, bounded search, concurrent changes and capacities.
The existing public generator regression tests run alongside them.

## Administrative summary

Both successful and failed diagnostic responses also include `data.summary`:

- `inventoryInspected`: false when the city is unsupported or the 1,000-Place
  diagnostic inventory limit prevents inspection. In these cases zero inspected
  places must not be interpreted as an empty catalogue.
- `inspectedPlaces` and `placesWithInitialReasons`: numbers of rows actually
  included in the trace and rows with at least one initial exclusion reason.
- `initialReasonCounts`: Place counts per initial reason. A Place can have several
  reasons, so these counts must not be summed to calculate excluded Places.
- `recordedSequences` and `rejectedSequences`: sequence records in the trace and
  those with at least one failure reason. These are not provider call counts:
  fixed-rule rejection makes no provider request, and provider failure may stop
  before an attempt record is produced.
- `attemptReasonCounts`: recorded sequence counts per rejection reason, including
  pair and greedy extension phases. Direction-specific routed sequences remain
  separate records. Untested sequences are not counted.
- `selectedStops`: final stop count on success, otherwise zero. Passing earlier
  attempts do not imply that a route was ultimately returned.

Reason-count maps omit codes with zero occurrences. This summary adds no database
queries or provider calls, and is only part of the administrator endpoint; public
generation responses remain unchanged.
