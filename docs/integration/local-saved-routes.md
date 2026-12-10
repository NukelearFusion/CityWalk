# Route history and bookmarks — 2026-12-09

This corrects the earlier conflation of generation history with explicit saves. My Routes and Saved Routes are separate destinations using the existing typography, tokens, list styling and cross-platform dialogs.

## API and authentication audit

- `docs/api/openapi.yaml`, `POST /route-generator`: ephemeral `GeneratedRoute`, no persistent route ID, history or save/list operations. It explicitly does not persist generation results. Public curated routes can be fetched through `/routes` and `/routes/{routeId}`.
- The current auth contract uses Bearer access tokens and `GET /user/me` for authoritative identity. Existing client `setAccessToken` stores only an in-memory token. Client sign-in/register forms are still disconnected compatibility scaffolding; this change does not implement full registration, verification, refresh or secure session persistence.
- Historical Express `/saved-plans` uses cookie auth, old RouteStop IDs/interests/people, recomputes statistics and omits current API geometry. `/favorites` references curated routes using the legacy model. Neither supports lossless generated snapshots, current auth, or generation history. Reusing these would silently mix incompatible contracts.
- No backend endpoints, schemas, API-generated types, public resource deletion, or generation request bodies were changed. Authenticated fallback remains local, without cloud sync.

## Shared representation and independent collections

`lib/route-library.ts` maintains one versioned document per owner:

| Field | Contents |
| --- | --- |
| `routes` | Unique local IDs and complete immutable API route snapshots |
| `history` | Independent generation-event IDs, route references, actual generation timestamps, exact successful requests |
| `bookmarks` | Independent bookmark IDs, route references, save timestamps and available successful requests |

Every successful generation/regeneration creates a history event before the flow completes. Identical results of separate generations remain separate events but share snapshot data. Only a successful result is recorded; failed requests, canceled confirmations, suppressed double submissions and results arriving after an account switch are excluded. History sorts by actual timestamp, newest first. Opening any existing route does not record history.

Explicit bookmarks deduplicate identical full snapshots, including reordered object keys, irrespective of entry point or creator. Changed snapshots remain distinct versions; the API does not provide a canonical persistent ID for generated walks. Curated metadata is preserved without inventing generation preferences. Both collections reopen through the existing active route viewer and map.

Removal deletes only the selected reference. Snapshots are collected only when neither collection references them. No DELETE request is sent to any public route endpoint. Generating again, deleting history or removing bookmarks never mutates a saved version or another user's resource.

React Query uses owner-scoped keys and updates only the mutation's original owner after durable writes. Reads/mutations serialize within one runtime; there is no cross-tab transaction guarantee. Explicit reads and writes use strict errors through the existing storage abstraction. Corrupt data is not silently discarded. On history-write failure, the successful route stays visible with a retry that saves the same event ID without regenerating or duplicating it; another generation is blocked until that write is resolved.

## Storage, migration and account changes

AsyncStorage supplies native persistence and its existing localStorage backend supplies browser persistence. Keys are `trasa.route-library.v2.guest` and `trasa.route-library.v2.account%3A<verified-user-id>`.

- No token: guest collection and existing guest draft/current keys.
- Token supplied through existing `setAccessToken`: all local collections are hidden while `/user/me` verifies identity. Tokens/claims are never treated as an account ID.
- Verified identity: load only that account's local library, draft and active viewer. No guest import. Token rotation re-verifies identity.
- Verification failure: keep collections hidden, expose Retry, and retain all owners' stored data. Do not fall back to another identity.
- Account switch/sign-out: remount active planning/viewer state, switch query/storage scope, and ignore stale identity responses/in-flight generation results. Signing out restores guest data. Late mutations update their original owner's cache only.
- Guest-to-account merge/sync is unsupported by the backend and is deliberately not simulated. Guest records remain accessible as guest; account records remain available on this device when the same verified account returns. Tokens themselves retain their existing in-memory lifecycle.

On the first successful guest library load, `trasa.saved-routes.v1` migrates to bookmarks only, with full route/request data, IDs and save dates retained. Duplicate snapshots coalesce. The original source key is retained as a backup. The presence of the v2 document marks migration complete, so removed bookmarks do not reappear after restart. Invalid source data or failed migration writes report an error and leave the source untouched. Account libraries never import this unscoped legacy guest data.

Existing guest preferences/current route keys remain readable. The previous implementation retained only one active result and explicit saves, so a complete historical generation log cannot be reconstructed. Migration does not invent generation dates or reclassify explicit bookmarks as history.

## Automated verification

| Check | Result |
| --- | --- |
| `npm --prefix client run typecheck` | Pass |
| `npm --prefix client run lint` | Pass, no warnings |
| `npm --prefix client run test:frontend` | 12 passed |
| `npm --prefix client run test:api` | 21 passed |
| `npm --prefix client run test:maps` | 5 passed |
| `npx expo export --platform web` (client) | Pass |
| `npx expo export --platform ios --platform android --output-dir /tmp/trasa-history-native` (client) | Both JS/Hermes exports passed |
| `npm --prefix client run api:generate` | Pass; generated API unchanged |
| `git diff --check` | Pass |

Frontend tests exercise event ordering, separate identical generation events, shared snapshots, immutable capture, independent deletions in both directions, bookmark deduplication/concurrency, curated saving without history, full reload, migration without source deletion/re-import, guest/account isolation, storage failure/retry, corruption handling, invalid references, stale identity responses and the actual transport token → `/user/me` identity lifecycle. Existing API/map suites retain budget, generation/exclusion/failure, locale parity and geometry coverage.

## Browser verification

Used the running Expo web app with explicit mock transport and real Leaflet/OpenStreetMap:

1. My Routes initially showed an empty generation history; Saved Routes retained the previous two bookmarks through migration.
2. A 30-minute infeasible generation displayed the existing error and left history empty.
3. Successful guest generation automatically appeared in My Routes without Save; reloading retained it.
4. Canceling regeneration left one history entry. Confirming generated a different route and produced two entries, newest first. Previously saved versions were unchanged.
5. Saved the regenerated route; it appeared in Saved Routes and history. Reopened it from Saved Routes and started the correct map/Place sequence.
6. Removed its bookmark with confirmation: both history entries remained. Saved it again, deleted only its history entry, then reloaded: the bookmark still existed.
7. Opened an Explore/popular curated route, saved it, reopened it with description intact and started it. It appeared only in Saved Routes; history gained no entry. Removed only that extra test bookmark afterward.
8. Browser error logs were empty. Verified the restored four-tab navigation and bookmark dialog at 390×844, then reset the viewport. Captured separate history and Saved Routes screenshots.

No production backend or real sign-in flow was exercised; account transitions were verified in tests using the real session state machine, transport and scoped store. iOS/Android JavaScript export does not prove runtime persistence. `xcrun simctl list devices booted` failed because CoreSimulatorService was unavailable, so on-device/native restart, map and modal behavior remain unverified.
