# Local setup and running

The app runs on this Mac. The database and login run on Supabase Cloud (see [decisions](decisions.md) D-009).

## One-time setup

1. Tools: Node 24 + pnpm, uv (Python 3.12), FFmpeg, Git. No Homebrew and no Docker (D-008, D-009).
2. Copy `.env.example` to `.env` and fill in your Supabase values. Never commit `.env`.
3. Link the env file for the web app: `ln -s ../.env web/.env.local`
4. Install dependencies: `pnpm install` and `cd backend && uv sync`
5. Log the Supabase CLI in once: `pnpm exec supabase login`, then `pnpm exec supabase link --project-ref <ref>`

## Everyday commands

The web app uses port **3100** (port 3000 is used by another project on this Mac).

| What | Command |
|---|---|
| Web app (http://localhost:3100) | `pnpm --filter web dev` |
| Backend API (http://localhost:8000) | `cd backend && uv run uvicorn aivf_backend.main:app --port 8000` |
| Backend checks | `cd backend && uv run ruff check . && uv run mypy && uv run pytest` |
| Web checks | `pnpm --filter web lint && pnpm --filter web exec tsc --noEmit && pnpm --filter web test` |
| New migration | `pnpm db:new <name>` |
| Apply migrations to Supabase | `set -a; . ./.env; set +a; pnpm db:push` (asks for confirmation) |

## Accounts

There is exactly one login account (the owner), created in the Supabase dashboard. Public sign-up is off in the dashboard, and the database also refuses new accounts (D-013).

## Running the app (from checkpoint 1b)

Two processes, in two terminals:

```bash
pnpm dev:web   # web app on http://localhost:3100
pnpm dev:api   # backend on http://localhost:8000 (uploads, file viewing)
pnpm dev:worker  # background jobs (third terminal)
```

Uploaded files are stored in `ASSETS_ROOT` (default `~/AIVideoFactory-Assets`), outside the repository.
