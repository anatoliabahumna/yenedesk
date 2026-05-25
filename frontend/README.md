# Frontend

The frontend is the YeneDesk web workspace. It is a Vite React 19 SPA with
TanStack Query, Tailwind, command navigation, persistent Desk Chat, and PWA
assets.

## Run

```bash
npm install
npm -w @yenedesk/frontend run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to
`http://localhost:3010`.

## Scripts

```bash
npm -w @yenedesk/frontend test
npm -w @yenedesk/frontend run build
npm -w @yenedesk/frontend run preview
npm -w @yenedesk/frontend run lint
```

## Structure

```text
frontend/
  index.html
  vite.config.js
  public/             PWA manifest and icons
  src/main.jsx        React root and service worker registration
  src/App.jsx         Routes and auth gate
  src/components/     Shell, navigation, Desk Chat, command palette, UI parts
  src/hooks/          Query hooks and Desk Chat orchestration
  src/lib/            API client, routes, dates, formatting, sanitizer
  src/modules/        Tasks, Notes, Finance, Fitness, Meals
  src/pages/          Home, Inbox, Review, Settings, Login
  src/test/           Vitest setup and HTTP stubs
```

## Runtime Behavior

- Browser API calls use relative `/api/*` URLs.
- Auth state is loaded from `/api/auth/session`.
- Mutations include CSRF headers when the backend provides a CSRF cookie.
- Desk Chat persists conversations through `/api/ai/conversations/*` and
  streams assistant responses from `/api/ai/ask`.
- Theme and density preferences are stored in `localStorage`.
- The app can be installed as a PWA from the built bundle.

## Tests

```bash
npm -w @yenedesk/frontend test
```

The Vitest suite covers the app shell, sidebar, command palette, Desk Chat
drawer, theme provider, pages, modules, query hooks, route helpers, formatting,
and sanitization.

Build validation:

```bash
npm -w @yenedesk/frontend run build
```

The build emits `dist/` with hashed assets, icons, manifest, and service-worker
assets.
