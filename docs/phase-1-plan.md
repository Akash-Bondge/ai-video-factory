# Phase 1 — Application Foundation and Safety

**Status:** Approved 2026-12-14. In progress, checkpoint 1a.
**Spec:** [requirements-v3.md](requirements-v3.md) §17 Phase 1 and §18 Definition of Done, with the edits in [decisions.md](decisions.md).

## Objective

A working application, running on the Mac against a Supabase Cloud database, with login, projects, references, characters, scenes, versioning, approvals, budget enforcement, job tracking, logs, storage controls, backups, tests and CI. **No AI providers and no paid API calls**; Supabase Cloud is the only external service (D-009).

## Technical decisions

| Area | Decision | Why |
|---|---|---|
| Repo layout | One repo: `web/` (Next.js), `backend/` (FastAPI and worker), `supabase/` (migrations), `docs/`, `scripts/` | One person, one place, one CI pipeline |
| Frontend | Next.js (App Router) + TypeScript + Tailwind, pnpm | Spec stack |
| Backend | FastAPI on Python 3.12, managed with uv | Spec stack; leaves the system Python alone |
| Database and login | **Supabase Cloud** free project (development); no Docker on the Mac | Docker can't run on this Mac (D-009) |
| Accounts | Single owner. Public sign-up disabled. Owner created with a local setup script | Personal app, smallest attack surface |
| Access control | Every workspace-owned table has `workspace_id`; Row Level Security checks membership | Spec §13 and §14; ready for future workspaces |
| API boundary | Browser → Next.js → FastAPI with the user's Supabase JWT; FastAPI verifies the JWT and queries **as the user**, so RLS still applies. Only the worker uses the service key | Secrets stay server-side; database-level protection |
| Versioning | Append-only `*_versions` tables. A database trigger blocks UPDATE/DELETE of version content | "Never overwrite" enforced by the database, not only by code |
| Files | `StorageAdapter` interface with a `LocalStorage` implementation. Files live under `ASSETS_ROOT` (default `~/AIVideoFactory-Assets`), outside the repo | Large files off the database; cloud storage can be added later |
| Uploads | Allow-listed MIME types checked by content sniffing, size limits, server-generated file names, path confinement to `ASSETS_ROOT`, SHA-256 recorded | Spec §13 file security |
| Jobs | Postgres `jobs` table + one Python worker (D-007): lease/heartbeat, retries with backoff, timeout, cancel flag, idempotency key | Durable; survives restarts; no extra services |
| Budget | `reserve_budget()` Postgres function atomically checks every applicable limit (monthly, provider, project, per video) and records a reservation; settled with the actual cost afterwards. Unknown cost → blocked until manually approved | Enforced in one place, safe under concurrency |
| Testing the money path | A built-in **"dummy" provider** that makes no network calls, with configurable fake costs, to exercise jobs and budget enforcement end to end | Meets "test enforcement before any paid service" without spending |
| Logs | `usage_records` for cost and usage; `audit_logs` written by the backend and DB triggers for logins, project, budget, approval, file and security events. Secrets never logged | Spec §13 audit logs |
| Retention | Asset status: active / rejected / archived / selected. Manual archive to a chosen folder; manual delete only after a confirmation screen listing every affected file. No automatic deletion | Spec §10 |
| Backups | `scripts/backup.sh` (pg_dump + asset copy with checksums) and `scripts/restore.sh`; backup runs recorded in the database. A nightly schedule via `launchd` is offered at 1d and only installed with your approval | Spec §16 |
| CI | GitHub Actions: lint, type check, unit tests, build; database tests against a throwaway Supabase started on GitHub's servers (never the real project); dependency audit | Spec §16 |

## Database (Phase 1 scope)

Created through migration files in `supabase/migrations/`. All workspace tables have `workspace_id`, timestamps, foreign keys, indexes and RLS policies.

- **Identity:** `workspaces`, `workspace_members` (users come from Supabase `auth.users`)
- **Production:** `projects`, `style_profiles`, `style_profile_versions`, `characters`, `character_versions`, `storyboards`, `scenes`, `scene_versions`
- **Prompts:** `prompts`, `prompt_versions`, `templates`, `template_versions`
- **Files:** `assets` (every file, including reference videos, immutable once stored), `asset_licences`
- **Control:** `approvals`, `providers`, `provider_configs`, `budgets`, `budget_reservations`, `usage_records`, `jobs`, `job_logs`, `audit_logs`, `backup_runs`

**Deferred to later phases:** research and scripts (Phase 2), rendered videos (Phase 5), YouTube channels and publishing (Phase 7), analytics (Phase 8). The full column-level schema is reviewed with you at the start of 1a before the first migration runs.

## Checkpoints

### 1a — Structure, login and projects
- You create the Supabase account and the development project; you put its keys into the local `.env` (never in chat). Create the folder structure and the first migration (workspaces, members, projects, audit logs), pushed with `supabase db push`.
- Login page, protected routes, single-owner setup script, sign-up disabled.
- Dashboard shell with the 8 sections (unfinished ones marked "coming in 1b/1c").
- Projects: create, list, edit, archive.
- CI skeleton. First commit after checking staged files. Create the public GitHub repo, enable secret scanning and push protection.
- **Demo:** log in, create and edit a project; logged out you cannot see anything.

### 1b — References, characters, scenes and versioning
- Storage adapter and upload validation. Reference Library: upload, preview, tag, licence and source notes.
- Characters with versions and reference images. Style profiles (manual basics).
- Storyboards and scenes: create, edit, reorder, duplicate; every save makes a new scene version; compare and restore.
- Prompt and template versioning.
- **Demo:** upload a reference video, build a character, make scenes, edit one three times, restore version 1.

### 1c — Approvals, budget, jobs and logs
- Approval workflow for the 8 stages (pending / approved / rejected / changes requested, with comments).
- Budgets and limits; `reserve_budget()` enforcement; usage history; alerts at 80 % and 100 %; changing a limit requires confirmation and is audited.
- Jobs and worker: queue, progress, retry, timeout, cancel, recovery after restart, duplicate prevention, all using the dummy provider.
- Usage and activity log views. Overview dashboard. Storage space warnings. Manual archive and delete with confirmation.
- **Demo:** set a $1 limit, queue dummy jobs costing $0.40 each, the third is blocked; kill the worker mid-job, restart it, and the job recovers.

### 1d — Backups, tests, CI and sign-off
- Backup and restore scripts and documentation; a real restore test into a fresh local database.
- Complete the automated tests for every §16 area, including failure cases.
- CI fully green. Security review of routes, RLS, secrets and file handling.
- Walk through the 20-point Definition of Done together.

## Files to be created

`web/**`, `backend/**`, `supabase/config.toml`, `supabase/migrations/*.sql`, `supabase/tests/*.sql`, `scripts/*.sh`, `.github/workflows/ci.yml`, `.env.example`, `docs/*.md` (setup, architecture, backup-and-restore, security). Nothing outside the repo except the asset folder `~/AIVideoFactory-Assets/`.

## Dependencies (to be installed, with reasons)

| Tool | Why | How |
|---|---|---|
| uv + Python 3.12 | Python version and backend environment, leaving the system Python alone | Astral's official installer into `~/.local/bin`, then `uv python install 3.12` ✅ installed |
| Supabase CLI | Links to the cloud project and pushes migrations (no Docker needed) | `pnpm add -D supabase` (project only) ✅ installed |
| FFmpeg + ffprobe | Video metadata and thumbnails for uploaded references (1b); rendering in Phase 5 | evermeet.cx Intel static build linked from ffmpeg.org, into `~/.local/bin` (D-010) ✅ installed |
| npm / PyPI packages | Next.js, React, Tailwind, @supabase/ssr; FastAPI, uvicorn, psycopg, pydantic, pytest, ruff, mypy | Locked versions in `pnpm-lock.yaml` and `uv.lock` |

Homebrew is not used: it no longer installs on Intel Macs (D-008).

## Risks

- **Internet dependency and project pausing:** the database is in the cloud and free projects pause after 7 days unused (D-009). Unpause from the dashboard; data is kept.
- **Mac sleep pauses the worker** (accepted in v3 §8). Jobs resume through lease recovery.
- **Public repo leak** (D-005). Mitigations as listed in the decision log.
- **No backup target yet:** no external drive and no Time Machine. Backups land in a separate local folder until a drive is available. An external SSD is recommended before Phase 4.
- **Intel/macOS support:** Homebrew has dropped Intel installs (D-008) and Docker can't run here (D-009). uv, Supabase CLI, Node and FFmpeg still ship Intel builds; re-check when upgrading any tool.
- **Native `pg_dump` for backups:** must be found without Homebrew or Docker; decided at 1d.

## Estimated costs

**$0.** Everything is open source or free tier: GitHub public repo with unlimited Actions minutes, and the Supabase Cloud free plan. Optional: external SSD, about $60–120.

## Tests

pytest (backend: auth, workspace access, versions, approvals, budget, jobs, files, permissions), pgTAP (RLS policies and immutability triggers), Vitest (frontend logic), Playwright smoke test (login, create project). Failure cases: budget exceeded, worker killed mid-job, job retried after failure, path traversal upload, cross-workspace access attempt.

## Deliverables

As listed in v3 §17 Phase 1. Sign-off against the 20-point Definition of Done in v3 §18.

## Approval required to continue

- **Before the first migration (1a):** you review the column-level schema.
- **At the end of each checkpoint:** demo and status report; you approve moving on.
- **Before `launchd` nightly backups (1d):** approval, since it is a persistent system setting.
- **End of Phase 1:** Definition of Done sign-off before Phase 2.
