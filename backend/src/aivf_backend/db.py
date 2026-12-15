"""Minimal Supabase REST access.

`as_user` queries with the logged-in user's token, so Row Level Security decides what is visible.
`as_service` uses the secret key and is used only after the user's rights were checked as the user.
"""

from typing import Any

import httpx
from fastapi import HTTPException, status

from .auth import CurrentUser
from .config import Settings


class Db:
    def __init__(self, settings: Settings, client: httpx.Client) -> None:
        self.base = f"{settings.supabase_url.rstrip('/')}/rest/v1"
        self.publishable = settings.supabase_publishable_key.get_secret_value()
        self.secret = settings.supabase_secret_key.get_secret_value()
        self.client = client

    def _headers(self, bearer: str, apikey: str) -> dict[str, str]:
        return {"apikey": apikey, "Authorization": f"Bearer {bearer}", "Accept": "application/json"}

    def as_user(self, user: CurrentUser, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        resp = self.client.get(
            f"{self.base}/{table}", params=params, headers=self._headers(user.token, self.publishable)
        )
        if resp.status_code != 200:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Database request failed")
        data: list[dict[str, Any]] = resp.json()
        return data

    def insert_as_service(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        if not self.secret:
            raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Backend secret key is not configured")
        resp = self.client.post(
            f"{self.base}/{table}",
            json=row,
            headers={**self._headers(self.secret, self.secret), "Prefer": "return=representation"},
        )
        if resp.status_code not in (200, 201):
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Database insert failed")
        created: list[dict[str, Any]] = resp.json()
        return created[0]

    def update_as_service(self, table: str, match: dict[str, str], changes: dict[str, Any]) -> int:
        if not self.secret:
            raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "Backend secret key is not configured")
        resp = self.client.patch(
            f"{self.base}/{table}",
            params={k: f"eq.{v}" for k, v in match.items()},
            json=changes,
            headers={**self._headers(self.secret, self.secret), "Prefer": "return=representation"},
        )
        if resp.status_code != 200:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Database update failed")
        return len(resp.json())

    def editable_workspace(self, user: CurrentUser) -> str:
        rows = self.as_user(
            user, "workspace_members", {"select": "workspace_id,role", "user_id": f"eq.{user.id}"}
        )
        for row in rows:
            if row["role"] in ("owner", "editor"):
                return str(row["workspace_id"])
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No workspace you can edit")
