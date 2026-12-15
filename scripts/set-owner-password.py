"""Set a new password for the app's owner account.

Run from the repository root:   uv run --no-project scripts/set-owner-password.py

You type the new password yourself (hidden). It is sent straight to Supabase over
HTTPS using the secret key in .env. It is never printed, logged or saved.
"""

import getpass
import json
import sys
import urllib.request
from pathlib import Path

MIN_LENGTH = 12


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (Path(__file__).resolve().parent.parent / ".env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def call(method: str, url: str, key: str, body: dict[str, str] | None = None) -> dict:
    req = urllib.request.Request(  # noqa: S310 - fixed https Supabase URL from .env
        url,
        method=method,
        data=json.dumps(body).encode() if body else None,
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
        return json.loads(resp.read() or b"{}")


def main() -> int:
    env = load_env()
    base, key = env["SUPABASE_URL"].rstrip("/"), env["SUPABASE_SECRET_KEY"]
    users = call("GET", f"{base}/auth/v1/admin/users?per_page=5", key).get("users", [])
    if len(users) != 1:
        print(f"Expected exactly one account, found {len(users)}. Nothing changed.")
        return 1
    user = users[0]
    print(f"Owner account: {user['email']}")
    if input("Set a new password for this account? (yes/no): ").strip().lower() != "yes":
        print("Cancelled. Nothing changed.")
        return 0

    while True:
        first = getpass.getpass(f"New password (at least {MIN_LENGTH} characters, hidden): ")
        if len(first) < MIN_LENGTH:
            print(f"Too short. Use at least {MIN_LENGTH} characters.")
            continue
        if getpass.getpass("Type it again: ") != first:
            print("The two entries don't match. Try again.")
            continue
        break

    call("PUT", f"{base}/auth/v1/admin/users/{user['id']}", key, {"password": first})
    print(f"Done. Log in at http://localhost:3100 with {user['email']} and your new password.")
    print("Save the password in your password manager.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
