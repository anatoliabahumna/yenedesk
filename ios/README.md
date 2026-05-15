# YeneDesk Native

YeneDesk Native is a SwiftUI daily command-center companion for the local YeneDesk backend. It brings tasks, notes, inbox captures, finance logs, workouts, recipes, meal planning, weekly review, weather context, integrations, settings, and offline cached snapshots into one native iOS experience.

This app is dev-only against a YeneDesk backend running without admin/API auth (e.g. localhost dev). It does not implement login. Do not point it at a production backend that requires authentication.

## What changed in this implementation

- The app boots through `WorkspaceStore`, validates a local backend URL, and opens the command center directly.
- The default backend URL is `http://localhost:3010`.
- The dashboard loads `/api/dashboard/summary` and surfaces priority tasks, stale/open loops, next-best actions, recent changes, notes, inbox captures, finance, movement, meals, weather, and quote context.
- Dashboard signal cards and cue rows route to the relevant native tab.
- The Review tab loads `/api/dashboard/review` and presents weekly highlights, gaps, carryover tasks, recent notes, money, movement, meals, and pending inbox items.
- Settings focuses on local backend status, server URL, weather location, safe integration metadata, Telegram webhook status, offline cache, and last live refresh.
- GET requests can show cached data when the backend is unavailable. Cached data is visibly labeled and mutation actions fail clearly unless they are explicit offline capture drafts.
- Task and meal-plan editing can clear optional relationships by sending explicit `null` values.

## Backend expectations

Run the backend locally first:

```bash
cd YeneDesk_Backend
npm ci
npm run dev
```

Then launch the app and use `http://localhost:3010` as the backend URL. On device, replace `localhost` with the Mac's LAN IP address and keep “Allow local network HTTP” enabled for development.

## Local verification

In this environment, the Swift sources were syntax-checked with:

```bash
swiftc -parse $(find YeneDeskNative YeneDeskNativeTests -name '*.swift' -print)
```

`xcodebuild` was not available in the container. Run the app and test target from Xcode on macOS for full build validation.

## Project map

```text
YeneDeskNative/
  App/                 App entry, root routing, workspace/local backend configuration
  Models/              Codable models and sync metadata
  Networking/          APIClient and API errors
  Persistence/         SwiftData cached GET responses
  ViewModels/          Module state and backend integration
  Views/               Today, Desk, Capture, Track, Review, Settings, shared UI
  Utilities/           Date, formatting, validation, rich-text helpers
YeneDeskNativeTests/   Swift unit tests
```
