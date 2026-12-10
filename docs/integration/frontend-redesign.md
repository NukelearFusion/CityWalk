# Trasa frontend redesign verification

Date: 2026-12-07. Reference: `docs/Poznań Route Planner.html`.

## Implementation

Implemented the six approved screen designs in the existing Expo / React Native app: Home, interests, budget, route overview, active map and stop details. City selection, time/intensity, Explore, independent Place details, account screens and shared loading/error states inherit the same theme. Phone, tablet and desktop layouts remain supported.

Home now has one generator entry, starting at city selection; the four explanatory stages are non-interactive. Interests offer Culture (`sightseeing`), Food and Entertainment, multi-selection, Select all and a dynamic count. Budget has mutually exclusive preset/custom modes with independent persisted drafts. The active whole-PLN amount alone determines validation, summary and API requests. Presets retain their existing 0/100/150/300 PLN values.

Route stops form a continuous numbered timeline. Stops are sorted by API `position` without mutating responses. Regeneration is beside Start Route; exclusions and preference editing remain available below the itinerary. Independent Places and embedded stops share the same detail presentation. Images are displayed when supplied; missing images use abstract brand architecture, without invented place information.

## Architecture and design system

Updated the existing theme and primitives, retaining Expo Router, React Query, storage, typed transport and platform map implementations. Nunito 800 renders headings; Manrope 400/500/600/700 renders functional text. Fonts load through Expo Font with the existing splash lifecycle. Imports target individual weights, so unused family assets are excluded from exports.

The palette, geometry, type scale and spacing remain centralized in `src/theme/tokens.ts`. Small secondary text uses `#74716B`, a slight accessibility adjustment from `#77746E`: approximately 4.62:1 contrast on `#FAF9F6`. Neutral badges use primary text for sufficient contrast on secondary surfaces.

Mapbox and Leaflet use the API LineString and numbered Place markers. The redesigned map measures its sheet height, fits around the overlay, keeps focused web markers in the visible area and raises web attribution above the sheet. Map marker hit areas, city selection and filter chips provide at least 44 px touch targets. No synthetic path, distance, duration or simulated map was added.

## Cleanup

Removed the Home interest shortcut component, its callbacks, step-navigation handlers and unused planner props; the custom amount slider and obsolete tier inference; duplicate CTA/subtle-text tokens; old font packages; unused gradient dependency; isolated stop-card presentation; unused stop-tone module and presentation-only category fields; unsupported per-stop walking/reason branches; and stale English/Polish copy.

Reference searches preceded deletions. API category definitions and nature fixtures remain because the actual contract and existing route/regeneration data still support them. Existing account/saved compatibility code remains outside this redesign's functional scope.

## Preserved behavior

Dynamic city/route discovery and filtering, all four wizard steps, persisted preferences and generated results, request validation, successful-request snapshots, regeneration/exclusions, previous-result retention on failures, ordered stops, Place resources, map geometry and coordinate validation, marker selection, recentering, route progression, external navigation URL construction, retry/loading/empty states, and English/Polish catalogs remain in place. Backend code and the OpenAPI contract were not changed.

## Contract discrepancies

- The API defines four category IDs, including `nature`; the approved UI offers three. Culture uses the existing `sightseeing` ID. Existing nature data remains readable, while restored wizard selections discard retired choices.
- `budgetPln` is per person only. There is no current group-size field or supported conversion rule. Whole group is visible but disabled with an explanation; no group fields are sent.
- Total time is required (30–720 minutes), despite the prototype marking it optional. The time/intensity step remains required.
- The response provides no personalized explanation or per-stop walking time. These prototype details are not fabricated.
- Existing sign-in/saved operations were already disconnected in `api/legacy.ts`; the redesign does not claim to implement them.

## Automated verification

All commands below ran in `client/` unless stated otherwise.

| Check | Result |
| --- | --- |
| Baseline `npm run typecheck`, `npm run lint` | Passed |
| Baseline `npm run test:api`, `npm run test:maps` | 16 API + 5 map tests passed |
| Final `npm run typecheck`, `npm run lint` | Passed; no lint warnings |
| Final `npm run test:api` | 21 passed |
| Final `npm run test:maps` | 5 passed |
| `npm run api:generate` | Passed; generated file unchanged |
| `npx expo export --platform web` | Passed |
| `npx expo export --platform ios --platform android --output-dir /tmp/trasa-native-export` | Both native JavaScript/Hermes bundles exported |
| `git diff --check` from repository root | Passed |

New regression coverage includes approved category IDs and restored selections, active/inactive budget isolation, preserved presets, custom bounds, draft restoration, generated request compatibility, immutable stop ordering and English/Polish key/placeholder parity. Existing transport, regeneration, exclusion, map geometry, coordinate and error-state tests pass.

The first cold web export emitted Leaflet CSS warnings for unused default marker/layer-control image URLs. Numbered custom markers rendered correctly in the browser. Native bundle exports are not native compilation or device verification.

## Browser verification

Used the running app with its configured mock transport and real Leaflet/OpenStreetMap map at 390 × 844. Confirmed:

- Home Generate Route opens step 1; stage labels provide no bypass.
- Exactly three interest options; Select all chooses three; individual deselection updates the count.
- Empty custom input blocks Continue; switching to presets restores valid preset validation and summary; switching back retains the draft.
- A 95 PLN custom budget survives forward/back navigation and reload; route generation succeeds with the selected preferences.
- Regeneration with exclusions replaces stops with a different supported result.
- Ordered timeline, selected stop details and Back to route work.
- Map path/markers render; marker selection, Next stop and recentering work; attribution remains visible above the sheet.
- An unavailable Place displays its error and retry action.
- Computed heading font is Nunito; bundled styles use Manrope for functional text.

Also checked Home at 1440 × 900 and interest selection at 320 × 640. Fixed the narrow-screen category label clipping and verified the option remained selectable with scrollable content and the fixed action visible. JPEG artifacts include all six reference screens plus independent Place, desktop Home and the smaller layout, stored in this chat's Codex visualization output.

The reference's outer and nested manifests/templates were decoded to inspect all six actual screen layouts, typography, colors and geometry. Browser policy blocked opening the local `file://` prototype; comparison therefore used its decoded screen markup/styles rather than a rendered side-by-side reference capture.

## Limits and final review

CoreSimulator services were unavailable: `xcrun simctl list devices booted` failed with service/permission errors. Native development compilation, simulator/device rendering, native Mapbox, device keyboard/safe-area behavior and external navigation app launch remain unverified. Polish keys and interpolation were tested; a complete Polish visual walkthrough was not performed. Live backend/provider behavior was not exercised; the typed client suites and configured mock transport were used.

Reviewed the complete diff for request changes, hardcoded prototype content, stale references, dependency churn, platform behavior and unrelated modifications. The original untracked HTML reference remains untouched. Changes are local; no commit, push or deployment was made.

Implementation references: [Expo 58 Font](https://docs.expo.dev/versions/v58.0.0/sdk/font/) and [Expo 58 Image](https://docs.expo.dev/versions/v58.0.0/sdk/image/).
