#!/usr/bin/env python3
"""Back up the database and the asset files (spec section 16).

    pnpm backup            # or: uv run --no-project scripts/backup.py

Creates ~/AIVideoFactory-Backups/<UTC timestamp>/ containing:
  schema.sql        app schema (public, private) for reference; restores normally replay the migrations
  auth_schema.sql   definition of auth.users / auth.identities (used by the local restore test)
  data_auth.sql     login accounts (auth.users, auth.identities); contains password hashes: keep private
  data_app.sql      all application data (public, private)
  counts.json       exact row count of every table at backup time (checked by the restore test)
  assets/           copy of ASSETS_ROOT (APFS clone when possible, so it uses little extra space)
  assets.sha256     SHA-256 of every asset file
  MANIFEST.sha256   SHA-256 of every file above; its own hash is recorded in the backup_runs table

Needs PostgreSQL 17 client tools in PG_BIN (default ~/.local/pgsql/bin). Never prints secrets.
Standard library only.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (REPO / ".env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def expand(p: str) -> Path:
    return Path(os.path.expanduser(p)).resolve()


def connection(env: dict[str, str]) -> dict[str, str]:
    """Host/user from .env overrides or from the Supabase CLI link (session pooler, IPv4)."""
    host, port, user = env.get("SUPABASE_DB_HOST"), env.get("SUPABASE_DB_PORT", "5432"), env.get("SUPABASE_DB_USER")
    if not (host and user):
        pooler = REPO / "supabase" / ".temp" / "pooler-url"
        if not pooler.exists():
            sys.exit("No database host: run `pnpm db:link` or set SUPABASE_DB_HOST and SUPABASE_DB_USER in .env")
        u = urllib.parse.urlparse(pooler.read_text().strip())
        host, port, user = u.hostname or "", str(u.port or 5432), urllib.parse.unquote(u.username or "")
    if not env.get("SUPABASE_DB_PASSWORD"):
        sys.exit("SUPABASE_DB_PASSWORD is not set in .env")
    return {"PGHOST": host, "PGPORT": port, "PGUSER": user, "PGDATABASE": "postgres",
            "PGPASSWORD": env["SUPABASE_DB_PASSWORD"], "PGSSLMODE": "require", "PGCONNECT_TIMEOUT": "20"}


def run(pg_bin: Path, tool: str, args: list[str], pgenv: dict[str, str], out: Path | None = None) -> str:
    exe = pg_bin / tool
    if not exe.exists():
        sys.exit(f"{tool} not found in {pg_bin}. Install the PostgreSQL 17 tools (docs/backup-and-restore.md).")
    result = subprocess.run([str(exe), *args], env={**os.environ, **pgenv}, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        # pg tools never echo the password; still, show only the last lines.
        sys.exit(f"{tool} failed:\n" + "\n".join(result.stderr.strip().splitlines()[-5:]))
    if out:
        out.write_text(result.stdout)
        out.chmod(0o600)
    return result.stdout


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def copy_assets(src: Path, dest: Path) -> tuple[int, int]:
    if not src.exists():
        dest.mkdir()
        return 0, 0
    # APFS clone (instant, shares blocks until a file changes); falls back to a normal copy.
    if subprocess.run(["cp", "-c", "-R", str(src), str(dest)], capture_output=True, check=False).returncode != 0:
        shutil.copytree(src, dest)
    incoming = dest / ".incoming"
    if incoming.exists():
        shutil.rmtree(incoming)  # half-finished uploads are not part of the backup
    files = [p for p in dest.rglob("*") if p.is_file()]
    return len(files), sum(p.stat().st_size for p in files)


def record_run(env: dict[str, str], row: dict[str, object]) -> None:
    base = env["SUPABASE_URL"].rstrip("/") + "/rest/v1"
    key = env.get("SUPABASE_SECRET_KEY", "")
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    req = urllib.request.Request(f"{base}/workspaces?select=id&limit=1", headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 - URL from our own .env
        ws = json.load(r)
    if not ws:
        print("  (no workspace yet; backup not recorded in the app)")
        return
    data = json.dumps({**row, "workspace_id": ws[0]["id"]}).encode()
    req = urllib.request.Request(f"{base}/backup_runs", data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=20):  # noqa: S310
        pass


def main() -> None:
    env = load_env()
    pg_bin = expand(env.get("PG_BIN", "~/.local/pgsql/bin"))
    root = expand(env.get("BACKUP_ROOT", "~/AIVideoFactory-Backups"))
    assets = expand(env.get("ASSETS_ROOT", "~/AIVideoFactory-Assets"))
    pgenv = connection(env)
    started = dt.datetime.now(dt.UTC)
    dest = root / started.strftime("%Y%m%dT%H%M%SZ")
    root.mkdir(parents=True, exist_ok=True)
    root.chmod(0o700)
    dest.mkdir()
    dest.chmod(0o700)
    print(f"Backing up to {dest}")

    try:
        common = ["--no-owner", "--no-privileges", "--quote-all-identifiers"]
        print("  database: schema…")
        run(pg_bin, "pg_dump", [*common, "--schema-only", "-n", "public", "-n", "private"], pgenv, dest / "schema.sql")
        run(pg_bin, "pg_dump", [*common, "--schema-only", "-t", "auth.users", "-t", "auth.identities"], pgenv,
            dest / "auth_schema.sql")
        print("  database: data…")
        run(pg_bin, "pg_dump", [*common, "--data-only", "-t", "auth.users", "-t", "auth.identities"], pgenv,
            dest / "data_auth.sql")
        run(pg_bin, "pg_dump", [*common, "--data-only", "-n", "public", "-n", "private",
                                "--exclude-table-data", "private.app_config"], pgenv, dest / "data_app.sql")

        tables = run(pg_bin, "psql", ["-At", "-c",
            "select table_schema || '.' || table_name from information_schema.tables "
            "where table_type = 'BASE TABLE' and table_schema in ('public', 'private') "
            "and table_name <> 'app_config' order by 1"], pgenv).split()
        tables += ["auth.users", "auth.identities"]
        query = " union all ".join(
            f"select '{t}', count(*) from {'.'.join(chr(34) + p + chr(34) for p in t.split('.'))}" for t in tables
        )
        counts = dict(line.split("|") for line in run(pg_bin, "psql", ["-At", "-c", query], pgenv).splitlines())
        (dest / "counts.json").write_text(json.dumps({k: int(v) for k, v in counts.items()}, indent=2))

        print("  assets…")
        asset_count, asset_bytes = copy_assets(assets, dest / "assets")
        with (dest / "assets.sha256").open("w") as f:
            for p in sorted((dest / "assets").rglob("*")):
                if p.is_file():
                    f.write(f"{sha256(p)}  {p.relative_to(dest)}\n")

        with (dest / "MANIFEST.sha256").open("w") as f:
            for name in ["schema.sql", "auth_schema.sql", "data_auth.sql", "data_app.sql", "counts.json", "assets.sha256"]:
                f.write(f"{sha256(dest / name)}  {name}\n")
        manifest_hash = sha256(dest / "MANIFEST.sha256")
        db_bytes = sum((dest / n).stat().st_size for n in ["data_auth.sql", "data_app.sql"])
        (dest / "backup.json").write_text(json.dumps({
            "started_at": started.isoformat(), "finished_at": dt.datetime.now(dt.UTC).isoformat(),
            "asset_count": asset_count, "asset_bytes": asset_bytes, "database_bytes": db_bytes,
            "manifest_sha256": manifest_hash, "tables": len(counts)}, indent=2))
        record_run(env, {"status": "succeeded", "started_at": started.isoformat(), "location": str(dest).replace(str(Path.home()), "~"),
                         "database_bytes": db_bytes, "asset_count": asset_count, "asset_bytes": asset_bytes,
                         "manifest_sha256": manifest_hash})
        print(f"Done: {len(counts)} tables, {sum(int(v) for v in counts.values())} rows, {asset_count} files "
              f"({asset_bytes / 1024**2:.1f} MB). Manifest {manifest_hash[:12]}…")
    except BaseException as exc:
        try:
            record_run(env, {"status": "failed", "started_at": started.isoformat(),
                             "location": str(dest).replace(str(Path.home()), "~"), "notes": str(exc)[:500]})
        except Exception:  # noqa: BLE001
            pass
        raise


if __name__ == "__main__":
    main()
