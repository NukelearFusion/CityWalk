# Local saved routes and targeted UI updates — 2026-12-09

The approved Trasa design is preserved. Brick red remains the primary action and map color. The centralized `success` token (`#278253`) marks Home instructions, completed wizard steps, selection checks and saved feedback.

## Persistence audit

- `docs/api/openapi.yaml`: `POST /route-generator` returns an ephemeral `GeneratedRoute` without a persistent ID or generated-route history/save/list operations. It accepts a per-person `budgetPln`; no group scope/size exists.
- The current auth contract uses Bearer access tokens. The client transport supports tokens, but the client sign-in/register bridge remains disconnected.
- `server/apps/api/src/modules/saved-plans/router.ts` is historical cookie-authenticated Express persistence. It accepts legacy stop IDs and planner interests/people, rebuilds statistics and stop data, and does not preserve the current response's geometry. It cannot losslessly store current API snapshots. Legacy favorites refer to curated routes and are a different resource.
- No backend endpoints, schemas, authentication flows or route-generation requests were changed.

Explicit saves use the existing AsyncStorage/localStorage infrastructure under `trasa.saved-routes.v1`, exposed through React Query. Each entry contains an independent deep copy of the complete route response (including ordered embedded Places, geometry, statistics and curated metadata when present), the successful generation request when available, a local ID and actual save timestamp. Active generation preferences/current route use separate existing keys.

Identical full snapshots deduplicate, including reordered object keys. Changed route data remains a distinct saved version. Read/modify/write operations serialize within one app runtime; this is not cross-tab transactional storage. Query cache updates occur after successful writes. Read/write failures are visible; malformed collections are not silently replaced. Regeneration changes only the active route. Individual deletion does not affect other saved snapshots.

These routes are device/browser-local, without account or cross-device synchronization. Clearing app/site data removes them. UI and README state this limitation. A future backend save API must support complete snapshots and the current authentication contract before replacing this store.

## UI and cleanup

- Route header overflow contains Save route and, when successful generation preferences exist, Regenerate route. Curated routes can be saved without inventing preferences. Start Route is the only primary footer action.
- A single cross-platform modal switches from overflow to explicit regeneration confirmation. Cancel does not invoke generation. Deletion also requires confirmation.
- My Routes displays name, city, duration, distance, stops, cost and save date. It supports empty/loading/error states, opening details, restarting and deleting. `/saved` redirects outside the tab navigator to `/my-route`; the disconnected duplicate Saved tab was removed.
- Budget is explicitly per person. Preset and custom modes retain their values and API validation; the unavailable group selector and its translations were removed.
- Removed disconnected saved/favorite client hooks and buttons, old Saved UI, obsolete route presentation types/tone mapping/row branches, unused account cache reset, standalone regeneration button API and stale translations. Existing server code and unrelated auth placeholders are preserved.

## Automated verification

All commands completed successfully:

| Check | Result |
| --- | --- |
| `npm --prefix client run typecheck` | Pass |
| `npm --prefix client run lint` | Pass |
| `npm --prefix client run test:api` | 21 passed |
| `npm --prefix client run test:maps` | 5 passed |
| `npm --prefix client run test:frontend` | 9 passed |
| `npm --prefix client run api:generate` | Pass; generated API unchanged |
| `npx expo export --platform web` (client) | Pass |
| `npx expo export --platform ios --platform android --output-dir /tmp/trasa-local-routes-native` (client) | Both JS/Hermes exports passed |
| `git diff --check` | Pass |

The nine new frontend tests exercise the real storage implementation: full lossless reload, concurrent duplicate saves, distinct snapshots, immutable capture, independent regeneration, deletion/reload, curated snapshots, write failure recovery, corrupt/read errors and invalid data/request rejection. The existing suites cover API requests, budget bounds/modes, generation errors and exclusions, category handling, translation parity, geometry and native map configuration.

## Browser verification

Used the running Expo web app with explicit mock transport and real Leaflet/OpenStreetMap, including a 390×844 mobile viewport.

- Empty My Routes → create route → city/interests → preset budget 150 PLN → generate original Stare Miasto route.
- Overflow → Regenerate route → Cancel retained the original. Explicit confirmation generated the alternative Plac Wolności/Zamek route while the saved original stayed unchanged.
- Saved both versions, verified disabled duplicate save, immediate collection updates, all displayed statistics/date and persistence after reload.
- Reopened the original, started it again and verified original Place markers on the map.
- Canceled then confirmed deletion of the alternative; reload retained the original and removed only the selected version.
- Generated with custom 95 PLN and reopened/saved the food route with actual 105-minute/350-metre/95-PLN response data.
- Verified curated saving without regeneration, then removed only that extra test snapshot.
- Rechecked the final single-modal implementation and cancellation; verified `/saved` lands on My Routes after moving the redirect outside Tabs.

Web verification uses deterministic mock routes; no production backend integration was exercised. Native JavaScript export does not verify native compilation, on-device rendering, Mapbox or native modal behavior. Those runtime checks remain outstanding.
