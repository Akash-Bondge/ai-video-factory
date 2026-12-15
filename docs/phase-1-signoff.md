# Phase 1 — Definition of Done (spec §18)

Status as of 2026-12-16. "Built" = code done and covered by automated tests that pass in CI. "Your check" = something to try once in the app.

| # | Requirement | Where | Status |
|---|---|---|---|
| 1 | Log in securely | /login; sign-up locked | Done (you log in daily) |
| 2 | Create and manage projects | Projects | Done |
| 3 | Upload and manage reference videos | Reference Library | Built; your check: upload one |
| 4 | Create and manage character profiles | Characters | Built; your check |
| 5 | Manually create and edit scenes | Storyboards & Scenes | Built; your check |
| 6 | View and manage background task statuses | Jobs (+ `pnpm dev:worker`) | Built; needs the 1c migration |
| 7 | Configure a monthly spending limit | Usage & Budget | Built; needs the 1c migration |
| 8 | App blocks operations over budget | `reserve_budget()`, worker | Built and tested ($1 limit: third $0.40 job blocked); needs the 1c migration |
| 9 | Approve or reject a workflow stage | Review & Approvals, scene page | Built; needs the 1c migration |
| 10 | Previous scene and asset versions are preserved | Version history; append-only tables | Done (tested) |
| 11 | Prompt and template versions are saved | Prompts & Templates | Built (tables are live; screens need no migration) |
| 12 | Workspace ownership enforced on every record | RLS on all tables | Done (tested) |
| 13 | View usage and activity logs | Usage & Budget → Activity log | Built; usage needs the 1c migration |
| 14 | Archive or delete selected assets after confirmation | Reference detail → Delete permanently | Built; needs the 1c migration |
| 15 | Warns when storage is running low | Banner on every page + Settings | Done (below 50 GB / 20 GB) |
| 16 | Backup procedures documented | docs/backup-and-restore.md, `pnpm backup` | Written; needs the PostgreSQL 17 tools |
| 17 | Restore procedure documented **and tested** | `pnpm restore:test` | Written; first test runs after the first backup |
| 18 | Automated tests running | 70 database checks (pgTAP), 32 backend tests | Done |
| 19 | GitHub CI working | 4 jobs: secrets, web, backend, database | Done (green) |
| 20 | API keys and sensitive information protected | docs/security.md | Done |

## Remaining to close Phase 1

1. Apply the 1c migration to Supabase.
2. Install the PostgreSQL 17 tools (≈344 MB download), run `pnpm backup` and then `pnpm restore:test`, and log the result in backup-and-restore.md.
3. Walk through the demos: upload a reference video; create a character; edit a scene three times and restore version 1; set a $1 limit, queue three dummy jobs and watch the third get blocked; stop the worker mid-job and see the job recover; approve a stage.
4. Your sign-off; then Phase 2 (manual story workflow) needs its own plan and approval.
