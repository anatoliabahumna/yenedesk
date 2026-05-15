# YeneDesk Native implementation notes

This version reorients the app around a local-development daily command center.

## Frontend changes

- Replaced the former login/session bootstrap with a `WorkspaceStore` local backend connection flow.
- Default backend URL is `http://localhost:3010`; local HTTP is allowed for localhost, `.local`, and private LAN addresses.
- `APIClient` no longer sends cookies, API-key headers, or session assumptions. It labels cached reads as cached/stale and keeps mutation failures explicit when the backend is unavailable.
- The Today dashboard now loads `/api/dashboard/summary` and shows attention items, next-best actions, recently changed items, signals, weather/quote context, priority tasks, recent notes, and stale snapshot banners.
- Dashboard cards and cue rows can jump to the relevant major tab.
- Review now loads `/api/dashboard/review` with highlights, gaps, carryover loops, recent notes, money, movement, meals, and inbox context.
- Settings now focuses on local backend status, server URL, weather location, integration metadata, Telegram webhook status, last live refresh, and offline cache controls.
- Task and meal-plan payloads encode explicit `null` values so users can clear task due dates and unlink meal recipes.
- Backend status checks use `/api/ready` with `/api/health` fallback.

## Validation performed in this environment

- `swiftc -parse $(find YeneDeskNative YeneDeskNativeTests -name '*.swift' -print)` completed successfully.
- `xcodebuild` is not available in this container, so an Xcode build/test run could not be executed here.

## Suggested local verification

Open `YeneDeskNative.xcodeproj` in Xcode, run the app against the backend on `http://localhost:3010`, then run the test target from Xcode or with `xcodebuild` on a macOS machine.
