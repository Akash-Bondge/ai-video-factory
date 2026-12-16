# AI Video Factory

A personal, low-cost platform for producing original AI-assisted YouTube storytelling videos, from idea to private upload, with full control over versions, approvals, spending and publishing.

**Status:** Phase 1 (Application Foundation and Safety) built; Phase 2 (Research and Story Development) built; Phase 3 (Production Planning) built, final checks in [docs/phase-3-signoff.md](docs/phase-3-signoff.md)

## Structure

| Folder | Contents |
|---|---|
| `web/` | Next.js dashboard (TypeScript, Tailwind) |
| `backend/` | FastAPI API and, from 1c, the background worker (Python 3.12, uv) |
| `supabase/` | Database migrations and database security tests |
| `docs/` | Requirements, decisions, plans, setup |
| `.github/workflows/` | CI: secret scan, web, backend and database checks |

## Documents

- [Requirements v3](docs/requirements-v3.md): the authoritative spec
- [Decision log](docs/decisions.md): approved changes and clarifications to the spec
- [Phase 1 sign-off checklist](docs/phase-1-signoff.md)
- [Phase 2 plan](docs/phase-2-plan.md) and [sign-off checklist](docs/phase-2-signoff.md)
- [Phase 3 plan](docs/phase-3-plan.md) and [sign-off checklist](docs/phase-3-signoff.md); [provider adapters](docs/provider-adapters.md)
- [Backup and restore](docs/backup-and-restore.md)
- [Security review](docs/security.md)
- [Phase 1 plan](docs/phase-1-plan.md): the current phase, checkpoints and dependencies
- [Setup and running](docs/setup.md): how to run the app locally

## Ground rules

- No paid or AI API calls without a tested budget check and explicit approval.
- Nothing is published publicly without explicit approval.
- Generated outputs and versions are never overwritten or deleted automatically.
- This repository is **public**: secrets, media, generated assets and backups are never committed (see `.gitignore`).
