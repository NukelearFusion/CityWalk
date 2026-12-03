# Expanded Poznań demo catalogue

After creating the original two-stop demo, run from server:

```sh
npm run places:demo:catalog
```

This copies eligible imported Poznań Places into new owned `[DEMO]` fixtures. The current
seed supplies25 distinct physical points in total, including the original two demo Places:
sightseeing, food, entertainment and nature. Imported Places are never enabled or edited.
Every fixture has10test visit minutes,0testPLN cost and test availability; none of those
values are verified tourist advice. Names/coordinates/categories come from existing seed
content, not a live POI service. Each description explicitly says technical demo only.

IDs are deterministic hashes. Repeated setup creates no duplicates and preserves existing
fixtures. The original two demo points and matching source points are deduplicated by exact
name/coordinates. A transaction checks ID ownership/collisions and the generator's30candidate
capacity before inserting anything. Start with `npm run places:demo` to create the two base
fixtures. To remove only this extension, retaining the original walk demo:

```sh
npm run places:demo:catalog -- --remove
```

Foreign-key restrictions prevent removal of any fixture referenced by a curated route.
The existing preview database guard rejects the main database, remote hosts and rollback DBs.

Live verification on2026-12-03, sightseeing,0PLN,max30minutes,low intensity:

- First: demo Muzeum Instrumentów Muzycznych + Ratusz,82m,1walking+20visits=21min.
- Excluding both returned demo Fara Poznańska + Muzeum Narodowe,152m,
  2walking+20visits=22min, with no repeated Place IDs.
- Three catalogue runs resulted in23added,0added,0added. Hash comparison confirmed the
  original imported Place records were unchanged; generated routes were not persisted.

Local machine output is in ignored catalog-regeneration-verification.json. Other seeds or
provider updates can give different walks/statistics. Selection is bounded, not optimal.
A longer first walk can consume most candidates; exclusions remain hard and an alternative
is never guaranteed for every combination of preferences. Nature places are farther apart
and may need more than30minutes. Tests cover a disjoint feasible regeneration explicitly.

Validation: all78 preview tests passed, with typecheck/lint. Browser Generate again
with Avoid places enabled replaced Fara+Muzeum Narodowe (22min) with Muzeum Instrumentów
Muzycznych+Ratusz (21min), no shared stops, and retained the enabled exclusion switch.
Changes remain local; PR2 is unchanged.
