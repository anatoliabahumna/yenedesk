# iOS

`YeneDeskNative` is a SwiftUI iOS/iPadOS companion for the YeneDesk backend.
It provides Today, Desk, Capture, Track, Review, Settings, offline cache, and
streaming Desk Chat.

## Requirements

- Xcode with an iOS 17+ SDK.
- `YeneDeskNative` scheme.
- A reachable YeneDesk backend.
- No package-manager dependencies.

## Run

Open `ios/YeneDeskNative.xcodeproj` in Xcode, select the `YeneDeskNative`
scheme, choose an iOS 17+ simulator or provisioned device, and run.

The backend URL is stored in app settings. The default URL is configured in
`YeneDeskNative/App/AppConfiguration.swift` as
`https://api.yenedesk.com`.

## Structure

```text
ios/
  YeneDeskNative.xcodeproj/
  YeneDeskNative/
    App/              Root state, configuration, tabs, module state
    Features/         Today, Desk, Track, Review, More, Settings, Setup
    Networking/       APIClient, APIError, API endpoint catalog
    Persistence/      SwiftData cached responses
    Models/           Backend DTOs
    Utilities/        Dates, formatting, validation, rich text, composers
    SharedUI/         Shared SwiftUI components
    Security/         Local development security notes
    Resources/        Assets and app icons
  YeneDeskNativeTests/
```

## Networking

`APIClient` sends JSON requests to `/api/*`, disables cookie storage, and marks
requests with `X-YeneDesk-Client: YeneDesk-Native`. It attaches the Supabase
bearer token only when the target URL is trusted for the current build. It
supports streaming Desk Chat by reading server-sent event lines from the
injected URL session, with JSON fallback when the server does not return SSE.

The project has explicit `Debug`, `TestFlight`, and `App Store` build
configurations. Local HTTP is accepted for localhost, private LAN addresses,
Tailscale IPv4 addresses, and the configured tailnet host only in `Debug`.
`Info-Debug.plist` contains the development ATS allowances; `TestFlight` and
`App Store` use `Info.plist`, which has no insecure HTTP or local-network ATS
exception and pins authenticated traffic to `api.yenedesk.com`.

## Tests

Run the `YeneDeskNativeTests` target from Xcode.

Command-line example:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
xcodebuild test \
  -project ios/YeneDeskNative.xcodeproj \
  -scheme YeneDeskNative \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro Max'
```

The tests cover API client behavior, Desk Chat view-model behavior, offline
cache, dashboard composition, review composition, refresh coordination, rich
text, dates, validators, and redesign flow.
