"""Login check: every protected request's token is verified by Supabase Auth itself.

The backend sends the token to Supabase (`GET /auth/v1/user`); only a token Supabase
accepts, for a logged-in user, is allowed. Results are cached briefly (by token hash)
to avoid a network round trip on every request. No local cryptography is needed (D-014).
"""

import hashlib
import time
from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import Settings, get_settings

CACHE_SECONDS = 60
_cache: dict[str, tuple[float, "CurrentUser"]] = {}

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    token: str  # forwarded to Supabase so Row Level Security applies to this user


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def http_client() -> httpx.Client:
    """Separate function so tests can replace the network."""
    return httpx.Client(timeout=10)


def verify_token(token: str, settings: Settings, client: httpx.Client) -> CurrentUser:
    key = hashlib.sha256(token.encode()).hexdigest()
    now = time.monotonic()
    cached = _cache.get(key)
    if cached and cached[0] > now:
        return cached[1]

    try:
        resp = client.get(
            f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
            headers={
                "apikey": settings.supabase_publishable_key.get_secret_value(),
                "Authorization": f"Bearer {token}",
            },
        )
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Login service unreachable") from exc

    if resp.status_code != 200:
        raise _unauthorized()
    data = resp.json()
    if data.get("role") != "authenticated" or not data.get("id"):
        raise _unauthorized()

    user = CurrentUser(id=str(data["id"]), email=data.get("email"), token=token)
    _cache[key] = (now + CACHE_SECONDS, user)
    return user


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.Client, Depends(http_client)],
) -> CurrentUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    return verify_token(credentials.credentials, settings, client)
