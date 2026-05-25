# Verification

Run these checks before committing product changes.

## Backend

```bash
npm -w @yenedesk/backend test
```

The backend suite uses Node's built-in test runner and covers routes, auth,
SQLite migrations, AI adapters, agent behavior, Telegram integration, command
execution, notes search, scheduler utilities, and validation.

## Frontend

```bash
npm -w @yenedesk/frontend test
npm -w @yenedesk/frontend run build
```

The frontend suite uses Vitest and JSDOM. It covers the app shell, sidebar,
command palette, Desk Chat drawer, settings, review, inbox, home, modules,
query hooks, route helpers, formatters, and sanitizer behavior.

The production build validates the Vite bundle and PWA manifest generation.

## Ops Dashboard

```bash
npm -w @yenedesk/ops-dashboard test
npm -w @yenedesk/ops-dashboard run build
```

The ops dashboard suite uses Node's test runner and covers auth, config,
environment update/restore, server routes, mutation gates, audit behavior, and
regression cases.

## Aggregate Gate

```bash
npm run ci
```

The aggregate gate runs backend tests, frontend tests, ops dashboard tests,
frontend build, and ops dashboard build.

## iOS

Use Xcode with the `YeneDeskNative` scheme and run the `YeneDeskNativeTests`
target. The tests cover date utilities, rich text parsing, dashboard
composition, API client behavior, offline cache, review composition, refresh
coordination, redesign flow, and Desk Chat view-model behavior.

Command-line validation requires the active developer directory to point at a
full Xcode installation:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
xcodebuild test \
  -project ios/YeneDeskNative.xcodeproj \
  -scheme YeneDeskNative \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro Max'
```

Adjust the simulator name to one installed on the machine.
