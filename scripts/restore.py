#!/usr/bin/env python3
"""Check and test-restore a backup made by scripts/backup.py.

    pnpm restore:verify [backup-dir]   # every file matches its SHA-256 (default: latest backup)
    pnpm restore:test   [backup-dir]   # restore into a throwaway local PostgreSQL and compare row counts

The test never touches the real Supabase project: it starts a temporary PostgreSQL server
in a temp folder on a random port (Unix socket only), replays the repository's migrations,
loads the backed-up data, compares every table's row count with counts.json, then deletes it.

For restoring the real service, follow docs/backup-and-restore.md.
"""

from __future__ import annotations

import hashlib
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]

AUTH_STUBS = """
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create schema auth;
create schema extensions;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
     (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select coalesce(current_setting('request.jwt.claim.role', true),
     (current_setting('request.jwt.claims', true)::jsonb ->> 'role')) $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
"""


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    path = REPO / ".env"
    if path.exists():
        for line in path.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def pick_backup(env: dict[str, str], arg: str | None) -> Path:
    if arg:
        path = Path(os.path.expanduser(arg)).resolve()
    else:
        root = Path(os.path.expanduser(env.get("BACKUP_ROOT", "~/AIVideoFactory-Backups")))
        candidates = sorted(p for p in root.glob("20*") if (p / "MANIFEST.sha256").exists()) if root.exists() else []
        if not candidates:
            sys.exit(f"No backups found in {root}")
        path = candidates[-1]
    if not (path / "MANIFEST.sha256").exists():
        sys.exit(f"{path} is not a complete backup (no MANIFEST.sha256)")
    return path


def verify(backup: Path) -> bool:
    ok = True
    for listing in ("MANIFEST.sha256", "assets.sha256"):
        for line in (backup / listing).read_text().splitlines():
            expected, name = line.split("  ", 1)
            target = backup / name
            if not target.exists() or sha256(target) != expected:
                print(f"  MISMATCH: {name}")
                ok = False
    print(f"Verify {backup.name}: {'all files match' if ok else 'FAILED'}")
    return ok


def test_restore(backup: Path, pg_bin: Path) -> bool:
    for tool in ("initdb", "pg_ctl", "psql"):
        if not (pg_bin / tool).exists():
            sys.exit(f"{tool} not found in {pg_bin}. Install the PostgreSQL 17 tools (docs/backup-and-restore.md).")
    work = Path(tempfile.mkdtemp(prefix="aivf-restore-"))
    data, sock, port = work / "data", work, str(random.randint(55000, 59000))  # noqa: S311 - not security related
    env = {**os.environ, "PGHOST": str(sock), "PGPORT": port, "PGUSER": "postgres", "PGDATABASE": "postgres"}
    for k in ("PGPASSWORD", "PGSSLMODE", "PGHOSTADDR", "PGSERVICE"):
        env.pop(k, None)

    def sh(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
        r = subprocess.run(list(args), env=env, capture_output=True, text=True, check=False)
        if check and r.returncode != 0:
            raise RuntimeError(f"{Path(args[0]).name} failed:\n" + "\n".join(r.stderr.strip().splitlines()[-8:]))
        return r

    def psql(*args: str) -> str:
        return sh(str(pg_bin / "psql"), "-v", "ON_ERROR_STOP=1", "-X", "-q", *args).stdout

    started = False
    try:
        print(f"Restore test of {backup.name} (temporary server in {work})")
        sh(str(pg_bin / "initdb"), "-D", str(data), "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-locale")
        sh(str(pg_bin / "pg_ctl"), "-D", str(data), "-l", str(work / "server.log"), "-w", "start",
           "-o", f"-p {port} -k {sock} -c listen_addresses=''")
        started = True
        print("  1/4 Supabase stand-ins (roles, auth schema)")
        psql("-c", AUTH_STUBS)
        # Skip Supabase-only column options (pg_attver) and our triggers on auth.users,
        # which the migrations below recreate.
        auth_schema = work / "auth_schema.sql"
        auth_schema.write_text("\n".join(
            line for line in (backup / "auth_schema.sql").read_text().splitlines()
            if "SET (pg_attver=" not in line and not line.startswith("CREATE TRIGGER")
        ))
        psql("-f", str(auth_schema))
        print("  2/4 Replaying migrations from the repository")
        for migration in sorted((REPO / "supabase" / "migrations").glob("*.sql")):
            psql("-f", str(migration))
        print("  3/4 Loading backed-up data")
        psql("--single-transaction", "-c", "set session_replication_role = replica",
             "-f", str(backup / "data_auth.sql"), "-f", str(backup / "data_app.sql"))
        print("  4/4 Comparing row counts")
        expected: dict[str, int] = json.loads((backup / "counts.json").read_text())
        ok = True
        for table, want in sorted(expected.items()):
            schema, name = table.split(".")
            got = int(psql("-At", "-c", f'select count(*) from "{schema}"."{name}"').strip())
            if got != want:
                ok = False
                print(f"    MISMATCH {table}: backup {want}, restored {got}")
        total = sum(expected.values())
        print(f"Restore test {'PASSED' if ok else 'FAILED'}: {len(expected)} tables, {total} rows")
        return ok
    finally:
        if started:
            sh(str(pg_bin / "pg_ctl"), "-D", str(data), "-m", "fast", "-w", "stop", check=False)
        shutil.rmtree(work, ignore_errors=True)


def main() -> None:
    if len(sys.argv) < 2 or sys.argv[1] not in ("verify", "test"):
        sys.exit(__doc__)
    env = load_env()
    backup = pick_backup(env, sys.argv[2] if len(sys.argv) > 2 else None)
    pg_bin = Path(os.path.expanduser(env.get("PG_BIN", "~/.local/pgsql/bin")))
    ok = verify(backup) and (sys.argv[1] == "verify" or test_restore(backup, pg_bin))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
