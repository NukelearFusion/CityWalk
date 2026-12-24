# Reviewed Poznań food catalogue: transfer preparation

Scope: local `citywalk` database on localhost:5433 versus the selected isolated
`citywalk_places_preview_<digits>` source. Production/Render was not contacted.
Client is unchanged. The approved local-main transfer is now complete; see the result below. Work is in `feat/reviewed-food-transfer`.
Swagger work remains in its separate worktree/branch.

## Observed catalogue differences

| Item                                    | Isolated source |    Local main target |
| --------------------------------------- | --------------: | -------------------: |
| Named imported OSM cafes/restaurants    |             131 | No Places tables yet |
| Reviewed enabled OSM venues selected    |              10 |                    0 |
| Confirmed weekly schedules among ten    |               8 |                    0 |
| Unknown/incomplete schedules            |               2 |                    0 |
| Existing administrative history for ten |               0 | No history table yet |
| Legacy Poznań stops                     |        Retained |                   25 |

Source: Weranda Caffe (80 PLN/60 min), Zielona Weranda (85/60), Stary Młyn (80/60),
Wedel (50/35), Cacao Republika (50/35), Brovaria (110/60), Ratuszova (140/75),
Bazar 1838 (120/75), Frontiera (65/45), Lavenda Wodna (85/60).
These remain planning estimates with their original review/provenance qualifications.
Wedel and Cacao are coffee stops; other reviewed venues are meals. The two unknown
schedules are Stary Młyn and Frontiera, not fabricated opening hours.

Before transfer, main had legacy cities/routes/stops but lacked places, osm_place_sources and
place_planning_changes. Existing preview migrations are prerequisites for any real
main transfer. Comparison does not apply them to main or start the hosted seed.
No matching venue was found among the 25 existing Poznań legacy stops.

## Duplicate policy

Thirty demo Places in the current main seed include two explicit replacements:

| Demo ID           | Reviewed OSM identity |
| ----------------- | --------------------- |
| demo_poi_brovaria | node/6525542573       |
| demo_poi_weranda  | node/430266133        |

The rehearsal keeps both demo rows but makes them unavailable, never deletes routes
or stop memberships, and leaves the reviewed canonical venues available. A linked demo
is a blocker and needs separate route review. A changed mapping/name/location also
blocks, instead of guessing. Names normalized for comparison and proximity (<200 m)
only produce possible-duplicate blockers; they never trigger an automatic merge.

The main demo seed is adjusted to skip these two explicit IDs if the corresponding
reviewed canonical OSM venue is available. It does not re-enable a retired copy after
restart. Existing active copies are not silently changed by startup: the planner must
retire them first. Unrelated DEMO_PLACES on/off behaviour and other demo rows remain.
The 30-row catalogue was extracted unchanged into a pure data module to allow inspection
and a rehearsal without running a seed against main.

## Commands (from this checkout's server folder)

```sh
npm ci
npm run build
# Reads source and main only. No main migrations or data writes.
npm run places:transfer:plan
# Creates a new local rehearsal DB, copies public content, migrates ONLY the copy,
# rehearses DEMO_PLACES and transfer twice, checks results, then drops the copy.
npm run places:transfer:rehearse
```

Commands write separate ignored reports under `docs/integration/`:
`reviewed-food-transfer-plan-verification.json` and
`reviewed-food-transfer-rehearsal-verification.json`
with permissions 0600. It includes the source snapshot, target blockers, before/after
public-content hashes and per-venue plan. It contains no DB URLs, credentials or copied
accounts. Historical reviewer IDs are retained as opaque audit strings, not user records.

The rehearsal writer rejects every DB name except `citywalk_transfer_rehearsal_<digits>`.
After explicit user approval, a separate `places:transfer:apply-local` command was added.
It accepts only local citywalk on localhost/127.0.0.1:5433, requires the successful
rehearsal/source snapshot, makes a full backup and verifies the unchanged legacy catalogue
before and after applying migrations and transferring in a serializable transaction. Creating/dropping a
rehearsal uses the same local DB role and needs CREATEDB privilege. Main content is read
in consistent snapshots; no users/passwords/sessions/favourites are copied to rehearsal.
The source catalogue is also read-only.

## Rehearsal result

- Main public content snapshot copied exactly to an empty isolated DB.
- Current main and preview migrations applied only to the isolated copy.
- 30 demo Places seeded; 10 canonical reviewed OSM Places inserted.
- Exactly two unlinked demo duplicates made unavailable; active total: 38.
  The separately seeded two-stop hosted walk would bring this to 40, the generator cap.
- All ten full Place records, source metadata, budgets, roles and schedules matched.
- Existing history count is zero; no history was invented. A separate synthetic test
  verified nonempty history transfer including IDs, snapshots, notes, actor and timestamp.
- Second transfer: zero new Places/history/retirements. Demo restart did not restore
  active duplicates. Legacy cities, routes, stops and images were preserved.
- Main public fingerprint was unchanged. Rehearsal DBs were cleaned up.

Exact OSM identity and original canonical ID are preserved. Different existing canonical
content/provenance, ID collisions or history collisions block the transaction, rather
than overwriting newer curation. All writes are one serializable transaction; the plan
fingerprint must still match. No new routes are created or published automatically.

## Preparation approval (completed for local main)

Confirm the intended destination (local citywalk versus a separately connected hosted
DB), approve applying the existing preview migrations there and review a regenerated
plan against its actual catalogue. The preparation does not imply remote access or
permission to change main. After that, a real apply operation can use the validated
mapping and recorded snapshot; route-linked duplicates require explicit resolution.

Validation: full Places integration suite, typed backend build and ESLint. Regression
coverage includes stale plans, writer DB-name restriction, duplicate detection, existing
curation conflicts, history collision/preservation and repeat-safe insertion.

## Applied to local main

The user explicitly approved migration and transfer to local citywalk. Result:

- Full PostgreSQL custom-format backup saved in ignored `_backup/` with mode 0600;
  header, restore catalogue, size and SHA-256 recorded in the apply receipt.
- Existing preview migrations applied to local main. Schema diff: no difference.
- Ten available reviewed canonical Places and complete source metadata inserted.
  Eight known schedules and two explicit unknowns retained, with original budgets/roles.
- Existing source history for these ten is zero, so zero historical records were
  invented. The tested writer preserves existing history snapshots and opaque actors.
- There were no demo Places in actual main, so no rows needed retiring. The two demo
  replacements remain explicitly guarded in the modified seed for future starts.
- Second transfer run inserted/updated zero Places/history/demos.
- Legacy cities/routes/stops/images and the source preview were unchanged.
- Main API read all ten Places (HTTP 200). Generation from main returned Stary Młyn +
  Cacao Republika for 130 PLN, 96 minutes. Unknown Stary Młyn hours remained unknown.

Private machine-local receipt:
`docs/integration/reviewed-food-transfer-apply-verification.json`.
It records the backup path/hash, approved source snapshot, migration output, plan,
results and API validation; it is ignored by Git and contains no connection strings.

```sh
# Explicit local-only command; do not use for hosted production.
npm run places:transfer:apply-local
```

A safe retry compares legacy values against the approved rehearsal, accepting additive
migration columns, but refuses changed source curation or conflicting target records.
Migration failure/transfer failure stops and writes a failure receipt; no destructive
automatic main rollback is attempted. Backup restore requires a separate explicit action.
No seeding or permanent main API process was started by the transfer. When starting main
later, use the backend branch with the duplicate-demo guard so old seed code cannot
recreate the two retired/replaced business entries. Remote production remains untouched.
