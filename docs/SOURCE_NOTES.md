# YeneDesk Clean Source

This is the cleaned canonical source folder created from `yenedesk_new_gui_v1`.

It keeps the meaningful GUI v1 hardening work:

- backend HTML sanitization
- versioned SQLite migrations
- stricter dashboard validation and AI ask throttling
- bounded finance, fitness, and meal list endpoints
- persisted Telegram recent-query context
- modular dashboard components
- frontend unauthorized-session handling

It also fixes the practical source-control/deployment issues found during review:

- removed `.git`, `.claude`, `.cursor`, `node_modules`, build outputs, logs, and local SQLite files
- replaced the root `.gitignore` with the cleaner live/GitHub ignore rules
- added `.cursor/` to ignored local metadata
- added `frontend/.gitignore`
- added GitHub Actions CI and production deploy workflows from the live GitHub base
- kept the DigitalOcean deploy materials already present in GUI v1

Use this folder as the source snapshot to inspect, commit, or port onto the live GitHub repository.
