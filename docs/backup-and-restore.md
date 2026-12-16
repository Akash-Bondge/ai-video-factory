# Backup and restore

Spec §16. What is protected, how to back up, how to check a backup, and how to restore.

## What needs protecting

| Data | Where it lives | How it is protected |
|---|---|---|
| Database (projects, characters, scenes, versions, approvals, budget, jobs, logs) | Supabase Cloud | `pnpm backup` dumps it to this Mac |
| Login accounts | Supabase Auth (`auth.users`) | Included in `pnpm backup` (`data_auth.sql`) |
| Uploaded and generated files | `ASSETS_ROOT` (default `~/AIVideoFactory-Assets`) | Copied by `pnpm backup` with SHA-256 checksums |
| Code, migrations, docs | GitHub | Every push |
| Secrets (`.env`) | This Mac only | Keep a copy in a password manager. Never in backups or Git |

Backups go to `BACKUP_ROOT` (default `~/AIVideoFactory-Backups`, folder permissions 700). They contain your data and password hashes: **do not upload them anywhere public**. This Mac has no external drive or Time Machine, so a backup on the same disk protects against mistakes and Supabase problems, not against losing the Mac. Copy the newest backup folder to an external drive or encrypted cloud storage from time to time.

## One-time setup: PostgreSQL 17 tools

Backups need `pg_dump`/`psql` version 17 (the Supabase database is Postgres 17). Homebrew and Docker are not available on this Mac (D-008, D-009), so we use the official macOS binaries published by EDB for the PostgreSQL project (universal build, runs natively on Intel):

```bash
mkdir -p ~/.local && cd ~/.local
curl -LO https://get.enterprisedb.com/postgresql/postgresql-17.9-1-osx-binaries.zip   # ~344 MB
unzip -q postgresql-17.9-1-osx-binaries.zip && rm postgresql-17.9-1-osx-binaries.zip
~/.local/pgsql/bin/pg_dump --version
```

Installed 2026-12-16: PostgreSQL 17.9-1, zip SHA-256 `06ffd17198621b93fffab6b5bcf73d8ba972d87328598fadd51133fcaa3ea600`, signed by Developer ID "EnterpriseDB Corporation (26QKX55P9K)". Nothing is installed system-wide; delete `~/.local/pgsql` to remove it. If macOS blocks the binaries, run `xattr -dr com.apple.quarantine ~/.local/pgsql`.

## Making a backup

```bash
pnpm backup
```

It records the run in the app (Settings → Backups shows a warning if the last backup is older than 7 days). The database password comes from `.env` and is passed to `pg_dump` through the environment, never on the command line.

### Optional: nightly backups

`scripts/launchd/com.aivf.backup.plist` runs `pnpm backup` at 02:30 when the Mac is awake. It is **not installed** unless you choose to:

```bash
cp scripts/launchd/com.aivf.backup.plist ~/Library/LaunchAgents/ && launchctl load ~/Library/LaunchAgents/com.aivf.backup.plist
```

Remove with `launchctl unload ~/Library/LaunchAgents/com.aivf.backup.plist && rm ~/Library/LaunchAgents/com.aivf.backup.plist`.

## Checking a backup

```bash
pnpm restore:verify            # every file still matches its checksum
pnpm restore:test              # full restore into a throwaway local database, then compare every table's row count
```

`restore:test` never touches Supabase. It starts a temporary PostgreSQL server in a temp folder (Unix socket only), replays the migrations from this repository, loads the backed-up data, compares the row counts recorded at backup time, and deletes everything afterwards. Run it after the first backup and after any migration.

## Restoring for real

### A. Some files were lost or damaged

Copy them back from `<backup>/assets/` into `ASSETS_ROOT`, keeping the same relative paths, then run `pnpm restore:verify` on the backup you used.

### B. The Supabase project is lost or broken

1. Create a new Supabase project (Postgres 17, same region). Turn **off** public sign-ups (Authentication → Sign In / Providers).
2. Put the new URL, keys, project ref and database password into `.env`.
3. `pnpm exec supabase link --project-ref <new ref>`, then `pnpm db:push` (recreates every table, function, policy and grant from the migrations).
4. Load the data (stops triggers so history is restored exactly, not rewritten):

   ```bash
   set -a && . ./.env && set +a
   B=~/AIVideoFactory-Backups/<timestamp>
   PGPASSWORD="$SUPABASE_DB_PASSWORD" ~/.local/pgsql/bin/psql \
     "host=<pooler host> port=5432 user=postgres.<new ref> dbname=postgres sslmode=require" \
     -v ON_ERROR_STOP=1 --single-transaction \
     -c "set session_replication_role = replica" -f "$B/data_auth.sql" -f "$B/data_app.sql"
   ```

   The pooler host is shown under Project Settings → Database → Connection string → Session pooler.
5. Log in with your usual email and password (the password hash is restored). Check projects, versions and the activity log.
6. Make a fresh backup straight away.

### C. Undo a bad change

Most edits never need a restore: versions are append-only (restore an old version in the app), projects and files are archived rather than deleted, and the activity log shows what changed.

## Restore test log

| Date | Backup | Result |
|---|---|---|
| 2026-12-16 | 20261216T061408Z (27 tables, 2 asset files) | Checksums match; restore into a fresh PostgreSQL 17.9 passed, all row counts equal |
