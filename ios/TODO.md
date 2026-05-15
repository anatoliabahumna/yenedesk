# iOS Deferred Core-Modules Scope

These are intentionally deferred from the current core modules pass so the iOS app mirrors backend shapes without taking on larger native-only UX work.

- Tasks: drag-reorder is web-only for this round. iOS uses smart views, complete/uncomplete, snooze, subtasks, and read-only recurrence display.
- Tasks: recurrence rule editing is web-only. iOS may show the humanized rule/raw DSL and preserve it when updating other fields.
- Notes: revision history is read-only on iOS. Restoring revisions stays web-only for this round.
- Finance: recurring transaction creation is web-only. iOS can view, pause/activate, and skip next.
- Finance: CSV import/export remains web-only.
- Shared schemas: Swift Codable mirrors are hand-maintained; keep model field names aligned with `@yenedesk/schemas` and backend JSON responses.
