# ios

## What it is

`YeneDeskNative` is a SwiftUI + SwiftData iOS/iPadOS app that talks to the
YeneDesk backend over plain HTTP. It is designed as a local-development
companion: the user types a backend base URL in Settings, the app probes
`/api/health` and `/api/ready`, then opens onto Today / Desk / Capture /
Track / Review tabs. There is no login flow on the device — the app sends
no auth headers and relies on the backend running in dev-bypass mode (or on
the same trusted LAN).

## Requirements

- **Xcode 16+** with the iOS 17.0 SDK (Swift 6.0 build setting in
  [YeneDeskNative.xcodeproj/project.pbxproj](YeneDeskNative.xcodeproj/project.pbxproj)).
- **Deployment target: iOS 17.0**, Universal binary (iPhone + iPad —
  `TARGETED_DEVICE_FAMILY = "1,2"`).
- Bundle identifier: `com.yenedesk.native` (tests target: `com.yenedesk.native.tests`).
- A reachable YeneDesk backend. Defaults to `http://localhost:3010`; for
  device testing, point at the dev machine's LAN IP.
- **No external dependencies.** No `Package.resolved`, no `Podfile`, no
  `Cartfile`. Only system frameworks: Foundation, Combine, SwiftUI,
  SwiftData.

## Install & run (dev)

1. Open `ios/YeneDeskNative.xcodeproj` in Xcode.
2. Select the `YeneDeskNative` scheme. Choose any iOS 17+ simulator or a
   provisioned device.
3. Run (`⌘R`). On first launch the app drops into `ConnectionSetupView` —
   enter your backend URL (e.g. `http://192.168.1.10:3010`) and toggle
   "Allow Local Network HTTP" if you're hitting a private LAN address.
4. The backend must be running and reachable. From the dev machine that's
   `npm -w @yenedesk/backend run dev`.

Tests:

- Run the `YeneDeskNativeTests` scheme in Xcode (`⌘U`) — pure logic
  XCTest cases, no UI tests.

**Local-development auth posture.** The companion stage is intentional. See
[YeneDeskNative/Security/LocalDevelopmentNotes.swift](YeneDeskNative/Security/LocalDevelopmentNotes.swift):
the file is empty by design ("YeneDesk Native does not store account
credentials, session cookies, or app auth API keys"). Re-enabling backend
auth without updating `APIClient` will cause every request to 401.

## Project layout

```
ios/
├── .gitignore
├── YeneDeskNative.xcodeproj/      # Xcode project (Swift 6, iOS 17.0 target)
│   ├── project.pbxproj
│   └── xcshareddata/xcschemes/YeneDeskNative.xcscheme
├── YeneDeskNative/                # App target
│   ├── YeneDeskNativeApp.swift    # @main; wires WorkspaceStore + DataChangeBus, owns modelContainer
│   ├── Info.plist                 # NSAllowsLocalNetworking=true, orientations, scene manifest
│   ├── App/                       # AppConfiguration, RootView, MainTabView, WorkspaceStore, DataChangeBus
│   ├── Features/                  # One folder per tab: Today/, Desk/, Track/, Review/, Settings/, Setup/
│   ├── Networking/                # APIClient, APIError, APIEndpoints
│   ├── Persistence/               # CachedResponse @Model, OfflineCache, OfflineCaptureStore
│   ├── Models/                    # Models.swift — Decodable DTOs for every backend endpoint
│   ├── Utilities/                 # DashboardComposer, DateUtilities, Formatters, RichTextCodec, Validators
│   ├── SharedUI/                  # Components.swift (StatusPill, MetricCard, DeskScreenBackground, etc.)
│   ├── Security/                  # LocalDevelopmentNotes.swift — intentionally empty
│   └── Resources/Assets.xcassets/ # AppIcon set, BrandBackground, BrandSurface, AccentColor
└── YeneDeskNativeTests/           # XCTest: DashboardComposer, DateUtilities, RichTextCodec, Validators
```

## Key entry points

- [YeneDeskNative/YeneDeskNativeApp.swift](YeneDeskNative/YeneDeskNativeApp.swift) —
  `@main`. Creates `WorkspaceStore` and `DataChangeBus.shared`, wraps the
  scene in `.modelContainer(for: CachedResponse.self)`.
- [YeneDeskNative/App/RootView.swift](YeneDeskNative/App/RootView.swift) —
  switches on `workspace.phase` between `LoadingOverlay`,
  `ConnectionSetupView`, and `MainTabView`. Attaches the SwiftData
  `OfflineCache` on appear and refreshes backend status on scene
  re-activation.
- [YeneDeskNative/App/WorkspaceStore.swift](YeneDeskNative/App/WorkspaceStore.swift) —
  `Phase` state machine; calls `client.get(APIEndpoints.ready)` falling back
  to `/api/health`; clears the offline cache on connection change.
- [YeneDeskNative/App/AppConfiguration.swift](YeneDeskNative/App/AppConfiguration.swift) —
  `UserDefaults`-backed config: `baseURL` (default
  `http://localhost:3010`) and `allowLocalNetworkHTTP` (default `true`).
- [YeneDeskNative/App/MainTabView.swift](YeneDeskNative/App/MainTabView.swift) —
  the 5-tab `TabView`. Routes `openModule("tasks")` etc. to the matching
  tab.
- [YeneDeskNative/Networking/APIClient.swift](YeneDeskNative/Networking/APIClient.swift) —
  `URLSession`-based client. Cookies disabled (`.never`), `Accept: application/json`,
  `X-YeneDesk-Client: YeneDesk-Native-Local`. Implements offline fallback
  via the attached `OfflineCache` whenever a `GET` fails or times out.
- [YeneDeskNative/Networking/APIEndpoints.swift](YeneDeskNative/Networking/APIClient.swift) —
  static endpoint catalog inside `APIClient.swift`. Every endpoint maps to
  a backend route under `/api/*`.
- [YeneDeskNative/Persistence/OfflineCache.swift](YeneDeskNative/Persistence/OfflineCache.swift) —
  SwiftData-backed `CachedResponse` store keyed by absolute request URL.
- [YeneDeskNative/Models/Models.swift](YeneDeskNative/Models/Models.swift) —
  Decodable shapes mirroring the backend JSON. Hand-maintained; there is no
  shared schema or codegen between this file and the backend.

## Configuration

- **Backend URL.** Persisted in `UserDefaults` under key `baseURL`. Default
  `http://localhost:3010`. Editable in `ConnectionSetupView` and the
  Settings tab.
- **Allow local-network HTTP.** Persisted in `UserDefaults` under key
  `allowLocalNetworkHTTP`. Default `true`. When `false`, only HTTPS or
  loopback hosts are accepted (`AppConfiguration.normalizedBaseURL`).
- **ATS exception.** `Info.plist` sets `NSAllowsLocalNetworking=true`. No
  other ATS exceptions; production releases pointed at a public HTTPS
  backend would not need this entry.
- **Build settings** (from `project.pbxproj`):
  - `IPHONEOS_DEPLOYMENT_TARGET = 17.0`
  - `SWIFT_VERSION = 6.0`
  - `MARKETING_VERSION = 3.0`, `CURRENT_PROJECT_VERSION = 3`
  - `TARGETED_DEVICE_FAMILY = "1,2"` (iPhone + iPad)
  - `PRODUCT_BUNDLE_IDENTIFIER = com.yenedesk.native`

No `Bundle.main.infoDictionary` lookups beyond the standard `$(EXECUTABLE_NAME)`/`$(PRODUCT_BUNDLE_IDENTIFIER)`
substitutions in `Info.plist`. No `ProcessInfo.processInfo.environment`
references.

## Tests

`YeneDeskNativeTests` target — pure XCTest, no UI:

- `DashboardComposerTests.swift` — verifies the
  Today-tab composer that turns API responses into view models.
- `DateUtilitiesTests.swift` — date parsing/formatting helpers.
- `RichTextCodecTests.swift` — TipTap-compatible rich-text codec used to
  round-trip note bodies.
- `ValidatorsTests.swift` — input validators (currency, dates, ranges).

Not covered: API integration (no recorded fixtures, no mocked URLSession),
view rendering, accessibility, the offline cache replay path, and any
SwiftUI snapshot tests.

## Build / deploy

- Archive via Xcode for App Store / TestFlight or generate ad-hoc IPAs as
  usual. There is no Fastlane configuration checked into this branch.
- No CI job builds the iOS target — the GitHub Actions workflows in
  [.github/workflows/](../.github/workflows) only build the Node workspaces.

## Known gaps / dev-mode caveats

- **No auth on requests.** `APIClient` sends `Accept` and the
  `X-YeneDesk-Client` marker — that's it. If you turn on backend auth
  (`API_KEY` or `SESSION_SECRET`), every request from the device will
  receive `401` and surface `APIError.unauthorized`.
- **Cookies are explicitly disabled** at the URLSession level. Even if you
  hit a session-cookie-protected backend through a reverse proxy, the
  client will not preserve the cookie across requests.
- **Plain HTTP is required for the default config.** `NSAllowsLocalNetworking`
  permits loopback / LAN; pointing the app at a public host with `http://`
  will fail at the ATS layer, not in `AppConfiguration`.
- **Offline cache is bounded by SwiftData, not by app logic.** Cached
  responses live until the user changes the backend URL (which calls
  `clearOfflineCache`) or uninstalls the app.
- **Deployment target mismatch with the workspace task brief.** This branch
  targets iOS 17.0, not iOS 26+. If you need a later target, bump
  `IPHONEOS_DEPLOYMENT_TARGET` in both build configurations of `project.pbxproj`.
- **No shared types with the backend.** `Models.swift` was hand-coded
  against the JSON shapes; backend schema changes that aren't propagated
  here will surface as `APIError.decoding(...)` at runtime.
- **`Security/LocalDevelopmentNotes.swift` is deliberately empty.** It
  exists so the absence of credential code is auditable. If you add a
  real auth scheme, replace this file with the actual implementation
  rather than scattering it into `APIClient`.
- **Capture/Inbox flow assumes the backend's `message_ingestions` store is
  reachable.** Offline drafts are buffered locally in `OfflineCaptureStore`
  and replayed on the next successful capture.
