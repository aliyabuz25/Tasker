# Contributing
- Work in small, working increments. Each change must keep `apps/api/test/chat.mjs` passing (`ALL PASSED`).
- UI changes: check in a browser on desktop and at 390px width, then rebuild the `api` image.
- DB changes: only as a new numbered file in `supabase/migrations/`, never by editing an applied one.
- Shortcuts you take go into `TECHNICAL_DEBT.md`, and user-visible changes into `CHANGELOG.md`.
- Git (once the repo is initialised): branch per feature (`feat/…`, `fix/…`), short imperative commit messages, PR with what was verified. Never commit `infra/.env` or keys.
- Follow AGENTS.md and SECURITY.md.
