# Anonymous route generator preview

`POST /api/v1/route-generator` is implemented only in the isolated local Places API.
It accepts the existing OpenAPI GenerateRouteRequest: cityId, 1–4 unique categoryIds,
integer budgetPln0..100000, integer maxMinutes30..720, walkingIntensity low/medium/high,
and up to50 unique excludePlaceIds. Unknown fields/queries, string coercion and duplicate
values are rejected with400 VALIDATION_ERROR. Unsupported city ->422 CITY_NOT_SUPPORTED.

Only complete, available, same-city Places intersecting requested categories are eligible.
Categories match with OR; every requested category need not be represented. Exclusions
are hard; unknown or external-city exclusions are harmless. Distances are supplied by
the pedestrian provider, never used as straight-line feasibility estimates. Low/medium/high
limits are inclusive3000/6000/10000m. Budget and total time use returned rounded statistics.

This first bounded implementation considers up to30 eligible candidates and tests ordered
pairs in both walking directions, preferring broader requested-category coverage and then
shorter geographic proximity as a ranking heuristic only. Successful pairs may be greedily
extended to8stops. It makes at most6 provider calls per request; it does not claim optimality
or maximal use of the time budget. Unexplored pairs on exhausted search budget, or pools
above30, return503 SERVICE_UNAVAILABLE rather than falsely asserting infeasibility.
An exhaustive search over all relevant pair candidates with none feasible returns422
NO_FEASIBLE_ROUTE. Provider failure remains503, not infeasibility. No fallback line is drawn.
The current provider adapter does not yet distinguish upstream no-connection codes from
other upstream failures: those currently remain service errors.

The result has city/title/categoryIds/statistics/ordered public embedded Places/geometry,
without a stored route ID, job or persistence. Selected Place data is rechecked after the
external request; concurrent edits or deletion return a retryable503. Normal read snapshot
semantics apply after this check. Existing curated routes and source DB are not written.

For explicit client opt-in, set:

```sh
EXPO_PUBLIC_BROWSE_API_URL=http://localhost:4050/api/v1
EXPO_PUBLIC_GENERATOR_API_URL=http://localhost:4050/api/v1
```

Generator override affects only anonymous POST /route-generator and suppresses main or
explicit access tokens. Browse-only override still leaves generation on its original
main/mock source. Omitting both settings preserves colleagues' original behavior.
The existing Expo58/OpenAPI generator screens and Mapbox integration are retained.

Live verification on2026-12-03: with the two `[DEMO]` Poznań Places, sightseeing,0PLN,
30minutes,low ->188m,3walking +20visits =23minutes,16geometry points. Excluding both
->422; persisted route count unchanged. Local report: generator-live-verification.json
(ignored). Imported Places were not automatically enabled or declared tourist-ready.

Tests cover anonymous shape/non-persistence, validation, unsupported city, OR matching,
unavailable Places, exclusions, budget/visit prechecks, inclusive routed limits, greedy
extensions, reverse direction, provider failures, concurrent edits and capacity exhaustion.
This remains a prototype with no live POI ingestion, traffic-aware durations, route
optimality guarantee or production exposure. Review real Places before production use.

Validation completed on2026-12-03: all77 preview tests and20 client API tests passed,
preview/client typechecks and linters passed. Browser wizard completed with Poznań,
sightseeing,0PLN,30minutes,low intensity and displayed the actual generated23minute
route and provider path on /plan/route. The response was ephemeral and had no route ID.
All work remains local on feat/places-postgres-ci; PR2 was not changed or published.
