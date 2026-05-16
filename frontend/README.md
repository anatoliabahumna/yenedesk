# frontend

## What it is

The YeneDesk web app: a Vite + React 19 SPA that renders the entire workspace
(Today, Tasks, Inbox, Notes, Finance, Fitness, Meals, Review, Settings) and
exposes a Cmd-K command palette wired to `/api/commands/*`. Installable as a
PWA via `vite-plugin-pwa`. Talks exclusively to the backend at same-origin
`/api/*`; no third-party APIs are called from the browser. State is fetched
via TanStack Query; auth state lives in an `AuthProvider` context.

## Requirements

- Node.js >= 22 (matches the root workspace engine).
- A running backend on `http://localhost:3010` (the dev proxy target). See
  [../backend/README.md](../backend/README.md) for how to start it.

## Install & run (dev)

```bash
# from repo root
npm install
npm -w @yenedesk/frontend run dev      # vite, port 5173
```

Open <http://localhost:5173>. Vite proxies `/api` to
`http://localhost:3010` ([vite.config.js:42-49](vite.config.js)). The PWA
service worker is registered in `main.jsx` but is not exercised in unit
tests.

**Dev-mode auth behavior.** When the backend has no auth configured,
`GET /api/auth/session` returns `{ authenticated: true, authMode: 'development_bypass' }`
and the AuthProvider drops the user straight onto the app. If you start the
backend with `SESSION_SECRET` + `ADMIN_PASSWORD` set, you'll be redirected to
`/login` and need to authenticate. Logout is wired up but is a no-op when
auth is bypassed.

Other commands:

```bash
npm -w @yenedesk/frontend test          # vitest run (JSDOM)
npm -w @yenedesk/frontend run build     # vite build → dist/
npm -w @yenedesk/frontend run preview   # serve the built bundle
npm -w @yenedesk/frontend run lint      # eslint
```

## Project layout

```
frontend/
├── index.html
├── vite.config.js          # React plugin, VitePWA, @-alias, /api proxy, Vitest config
├── tailwind.config.js
├── postcss.config.js
├── eslint.config.js
├── public/                 # PWA manifest + icons (192, 512, maskable-512), favicon,
│                           #   apple-touch-icon, mobile-browser-harness.html
└── src/
    ├── main.jsx            # createRoot + ThemeProvider; registers PWA service worker
    ├── App.jsx             # BrowserRouter, QueryProvider, ToastProvider, AuthProvider,
    │                       #   lazy-loaded routes + RequireAuth gate
    ├── App.test.jsx
    ├── index.css           # Tailwind base + paper-graphite theme tokens
    ├── components/         # Shared UI: AuthProvider, Layout, Sidebar, CommandPalette,
    │                       #   theme-provider, plus app/ brand/ command/ data/ help/ ui/ subtrees
    ├── hooks/              # TanStack Query wrappers + form/dialog/debounce helpers
    ├── lib/                # api (fetch + CSRF), query, routes table, dates, formatters,
    │                       #   sanitize, utils
    ├── modules/            # Per-domain pages: Notes, Tasks, Finance, Fitness, Meals
    ├── pages/              # Top-level routes: Home, Inbox, Login, Review, Settings
    │                       #   + home/ and settings/ subtrees
    └── test/               # Vitest setup, JSDOM helpers, cross-page tests
```

## Key entry points

- [src/main.jsx](src/main.jsx) — root mount, wraps `<App/>` in `<ThemeProvider/>`,
  registers the PWA service worker.
- [src/App.jsx](src/App.jsx) — declares the route table. All routes except
  `/login` go through `<RequireAuth/>` which consults `useAuth()` and either
  renders `<Layout/>` (with `<Outlet/>`) or redirects to `/login`.
- [src/components/AuthProvider.jsx](src/components/AuthProvider.jsx) — loads
  `/api/auth/session` on mount, exposes `login(password)` / `logout()`, and
  listens to the 401 bus from `lib/api.js`.
- [src/components/Layout.jsx](src/components/Layout.jsx) — outer chrome:
  sidebar, header, logout button, command-palette trigger, `g+<key>`
  navigation shortcut.
- [src/components/CommandPalette.jsx](src/components/CommandPalette.jsx) —
  cmdk-based palette. Debounces input 180 ms, calls `/api/commands/preview`,
  then on Enter calls `/api/commands/execute` (with `confirmed:true` for
  destructive intents). Resulting `clientAction` flips theme/density locally;
  resulting `route` triggers `navigate()`.
- [src/lib/api.js](src/lib/api.js) — `apiFetch` (auto-CSRF for non-safe
  methods), `apiJson`, `ApiError`, `onUnauthorized` 401-listener bus.
- [src/lib/routes.js](src/lib/routes.js) — single source of truth for
  navigation items (path, title, description, icon, keyboard shortcut). Used
  by `Sidebar`, `Layout` (g-shortcuts), and `CommandPalette`.
- [src/lib/query.js](src/lib/query.js) — TanStack Query default config.
- [src/components/theme-provider.jsx](src/components/theme-provider.jsx) +
  [src/components/use-theme.js](src/components/use-theme.js) — paper /
  graphite (light/dark) + density (compact/cozy/comfortable), persisted to
  `localStorage`.
- [src/pages/Inbox.jsx](src/pages/Inbox.jsx) — surfaces `message_ingestions`
  rows from the backend so AI-captured drafts can be confirmed or edited
  from the browser.
- [src/pages/Settings.jsx](src/pages/Settings.jsx) — composes the panels
  under `src/pages/settings/` (Core, Security, Workspace, AI, Backup,
  Telegram, Weather).

## Configuration

There are **no `import.meta.env.*` references** anywhere under `src/`. The
frontend reaches the backend at relative `/api/*` URLs; the dev proxy in
[vite.config.js:42-49](vite.config.js) targets `http://localhost:3010`, and
in production nginx (or the `Dockerfile.frontend` nginx image) does the
proxying.

Theme and density are persisted client-side via `localStorage`; auth and
CSRF are HTTP-only and JS-readable cookies set by the backend.

## Tests

`npm -w @yenedesk/frontend test` runs Vitest on JSDOM. Setup in
[src/test/setup.js](src/test/setup.js). Coverage:

- Component-level: `App`, `Layout`, `Sidebar`, `CommandPalette`,
  `command/CommandPreview`, `brand/BrandMark`, `theme-provider`,
  `data/data-primitives`, `ui/primitives`, `ui/kbd-chip`,
  `app/Masthead`.
- Page-level: `pages/Review.test.jsx`, `pages/Settings.test.jsx`,
  `test/Home.test.jsx`, `test/Inbox.test.jsx`, `test/Notes.test.jsx`.
- Module-level: `modules/Fitness.test.jsx`, `modules/Meals.test.jsx`,
  `modules/Tasks.test.jsx`, `modules/components/FinanceOverview.test.jsx`.
- Hooks: `useDashboardData`, `useFinanceData`, `useInboxData`,
  `useMealsData`, `useReviewData`.
- Lib: `dates`, `formatters`, `routes`, `sanitize`.

Not covered: live API integration (all fetches are stubbed via
`src/test/http.js`), Tailwind output / visual regressions, the
service-worker registration in `main.jsx`, and the PWA manifest.

## Build / deploy

- `npm -w @yenedesk/frontend run build` → `dist/` with hashed assets and the
  PWA manifest/icons. `vite-plugin-pwa` is set to `registerType: 'autoUpdate'`
  with `navigateFallbackDenylist: [/^\/api\//]` so SPA navigation never
  shadows the API.
- Docker: [Dockerfile.frontend](../Dockerfile.frontend) builds the bundle in a
  Node 22 image, then copies into `nginx:1.27-alpine`. The image uses
  [deploy/docker/frontend-nginx.conf](../deploy/docker/frontend-nginx.conf)
  which proxies `/api/` to the `backend` compose service.
- Bare-metal: the deploy bundle (created by CI) ships `frontend/dist` to
  `/opt/yenedesk/current/frontend/dist`, and
  [deploy/digitalocean/nginx-desk-local.conf](../deploy/digitalocean/nginx-desk-local.conf)
  serves it.

## Known gaps / dev-mode caveats

- **Login screen vs. dev bypass.** When the backend reports
  `authMode: 'development_bypass'`, the AuthProvider considers the user
  authenticated without any login step. If you later toggle on real auth on
  the backend without restarting the frontend tab, the next 401 will route
  you to `/login`.
- **No environment-driven backend URL.** The frontend cannot be pointed at a
  remote backend without either (a) deploying it behind the same origin or
  (b) editing the `server.proxy` in `vite.config.js`. The iOS app, by
  contrast, has a runtime base URL.
- **PWA caching is aggressive.** `workbox.globPatterns` includes all
  `.{js,css,html,svg,png,ico,woff2}` assets. After a deploy, users may need
  a hard refresh until the auto-updating SW picks up the new manifest.
- **Service worker registration is wrapped in a `try/catch`.** It will log
  a warning and continue rather than block app boot if registration fails;
  no telemetry is sent.
- **CSRF token is only added on non-safe methods.** The middleware reads the
  `yenedesk_csrf` cookie; if a cross-tab logout invalidates the cookie, the
  next mutation will 403 until the AuthProvider's 401-bus listener kicks in
  on the subsequent request.
- **No analytics or error reporting.** Errors surface only through
  `useToast()` and `console.error`.
