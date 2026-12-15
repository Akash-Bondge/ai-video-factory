import httpx
import pytest
from fastapi.testclient import TestClient

from aivf_backend import auth
from aivf_backend.config import Settings, get_settings
from aivf_backend.main import create_app

TEST_URL = "https://example-test.supabase.co"
GOOD_TOKEN = "good-token"
OWNER = {"id": "11111111-1111-1111-1111-111111111111", "email": "owner@example.com", "role": "authenticated"}


def fake_supabase(request: httpx.Request) -> httpx.Response:
    """Stands in for Supabase Auth: no network calls in tests."""
    assert request.url == httpx.URL(f"{TEST_URL}/auth/v1/user")
    assert request.headers["apikey"] == "publishable-test"
    token = request.headers["Authorization"].removeprefix("Bearer ")
    if token == GOOD_TOKEN:
        return httpx.Response(200, json=OWNER)
    if token == "anon-token":
        return httpx.Response(200, json={**OWNER, "role": "anon"})
    return httpx.Response(401, json={"msg": "invalid JWT"})


@pytest.fixture
def client() -> TestClient:
    auth._cache.clear()
    settings = Settings(
        supabase_url=TEST_URL,
        supabase_publishable_key="publishable-test",  # type: ignore[arg-type]
        _env_file=None,  # type: ignore[call-arg]
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[auth.http_client] = lambda: httpx.Client(
        transport=httpx.MockTransport(fake_supabase)
    )
    return TestClient(app)


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_me_requires_token(client: TestClient) -> None:
    assert client.get("/api/me").status_code == 401


def test_me_accepts_token_supabase_accepts(client: TestClient) -> None:
    r = client.get("/api/me", headers={"Authorization": f"Bearer {GOOD_TOKEN}"})
    assert r.status_code == 200
    assert r.json() == {"id": OWNER["id"], "email": OWNER["email"]}


@pytest.mark.parametrize("token", ["forged-or-expired", "anon-token"])
def test_me_rejects_tokens_supabase_rejects(client: TestClient, token: str) -> None:
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_supabase_unreachable_is_503(client: TestClient) -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("offline")

    client.app.dependency_overrides[auth.http_client] = lambda: httpx.Client(  # type: ignore[attr-defined]
        transport=httpx.MockTransport(down)
    )
    assert client.get("/api/me", headers={"Authorization": "Bearer other"}).status_code == 503
