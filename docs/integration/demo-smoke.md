# Canonical browsing smoke demo

This technical fixture is only for a verified local `citywalk_places_preview_<digits>`
database. It does not mark imported Places as reviewed or alter production/development
routes. Its two new Places and one route are explicitly labelled `[DEMO]`, with fixed
owned IDs and a technical-only description. Visit times are test values, not tourist advice.

From `server`, after the normal preview migration verification and local ORS key setup:

```sh
npm run places:demo
npm run places:dev
```

The helper creates the demo once and publishes it using the real foot-walking provider.
Repeated runs reuse the same route and valid snapshot, without duplicates. Credentials
are read from the ignored `.env.places-preview` and never printed. Missing keys or
unexpected existing records stop setup. Removal targets only the owned demo records:

```sh
npm run places:demo -- --remove
```

Start the current Expo58 client separately from `client`:

```sh
EXPO_PUBLIC_API_MOCK=true EXPO_PUBLIC_BROWSE_API_URL=http://localhost:4050/api/v1 npm run web -- --port 8082
```

If React Native DevTools installation prevents local startup, the verified web-only
fallback is `CI=1 EXPO_OFFLINE=1` plus `--no-dev`. This disables hot reload: restart the
server after code changes. There is no native Mapbox change in this smoke work.

Open http://localhost:8082/explore, select Poznań, open `[DEMO] Spacer testowy — Poznań`,
then Start Route and Next stop. Direct detail:
http://localhost:8082/route/preview_demo_walk_v1

Verified on 2026-12-03: real provider returned188m,3walking minutes +20visit minutes
=23total minutes,16path points. The card rounds188m to200m for display. Browser checks
confirmed city -> route -> map -> last stop, full provider path and both numbered markers.
No external navigation, account sign-in or production publication was performed.

Visual QA found that the dependency CSS side-effect import was absent in this web build:
Leaflet panes and tiles had position:static. The map now waits for a local stylesheet
served from public/leaflet before initialization, then renders/fits geometry after map
readiness. The vendored Leaflet1.9.4 CSS/images retain the upstream BSD2 license. When
upgrading Leaflet, refresh these assets from the installed package with its license.

Rerunning db:places:verify selects a new preview database. Stop/restart the preview API
and recreate the demo afterwards; never assume a running API has changed its DB because
the verification report changed.
