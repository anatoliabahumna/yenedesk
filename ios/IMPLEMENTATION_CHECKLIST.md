# Implementation checklist

## Local command-center flow

- [x] App launches into a local backend workspace model instead of an account/session model.
- [x] Settings can edit and test the backend server URL.
- [x] Backend status, last status check, and last live refresh are visible.
- [x] Cached snapshots are visibly labeled as cached/stale.
- [x] Mutation failures remain explicit when the backend is unavailable.
- [x] Offline capture drafts are queued and retried without presenting stale live data as current.

## Dashboard and review

- [x] Today uses `/api/dashboard/summary`.
- [x] Attention items show overdue, due-today, stale, waiting, and gap signals.
- [x] Next-best actions are derived from the actual workspace state.
- [x] Recently changed items show recent movement across modules.
- [x] Summary cards include inbox, spending, workout, and meal signals.
- [x] Summary cards and cue rows route to relevant native tabs.
- [x] Review uses `/api/dashboard/review`.
- [x] Review shows weekly highlights, gaps, carryover/open loops, and module context.

## CRUD and data integration

- [x] Notes support list, create, edit, pin, filter/search, and delete.
- [x] Tasks support list, create, edit, delete, complete/reopen, due dates, and type.
- [x] Inbox supports pending/recent views, confirm, cancel, and draft-action editing.
- [x] Finance supports categories and transactions with create/edit/delete.
- [x] Fitness supports workout logs with create/edit/delete.
- [x] Recipes support create/edit/delete and meal-plan linking.
- [x] Meal plans support create/edit/delete and nullable recipe relationships.
- [x] Settings supports weather location, safe integration metadata, Telegram webhook status/actions, and cache controls.

## Native polish

- [x] SwiftUI `NavigationStack`, `TabView`, sheets, forms, lists, swipe actions, pull-to-refresh, and toolbar actions.
- [x] Bold module colors, cards, empty states, status pills, and sync feedback.
- [x] Light/dark-friendly system materials and native typography.
- [x] Dynamic Type resilient layouts using flexible cards and adaptive grids.
- [x] Animated dashboard refresh and transient capture feedback.
