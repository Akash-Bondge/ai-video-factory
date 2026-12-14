import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from aivf_backend import auth
from aivf_backend.config import Settings, get_settings
from aivf_backend.main import create_app

TEST_URL = "https://example-test.supabase.co"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


class FakeJWKClient:
    """Stands in for Supabase's published keys: no network calls in tests."""

    def get_signing_key_from_jwt(self, token: str):  # noqa: ANN201
        class Key:
            key = PRIVATE_KEY.public_key()

        return Key()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    settings = Settings(supabase_url=TEST_URL, _env_file=None)  # type: ignore[call-arg]
    monkeypatch.setattr(auth, "_jwks_client", lambda url: FakeJWKClient())
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    return TestClient(app)


def make_token(key: ec.EllipticCurvePrivateKey = PRIVATE_KEY, **overrides: object) -> str:
    claims: dict[str, object] = {
        "sub": "11111111-1111-1111-1111-111111111111",
        "email": "owner@example.com",
        "aud": "authenticated",
        "role": "authenticated",
        "iss": f"{TEST_URL}/auth/v1",
        "exp": int(time.time()) + 300,
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm="ES256")


def test_health(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_me_requires_token(client: TestClient) -> None:
    assert client.get("/api/me").status_code == 401


def test_me_accepts_valid_token(client: TestClient) -> None:
    r = client.get("/api/me", headers={"Authorization": f"Bearer {make_token()}"})
    assert r.status_code == 200
    assert r.json() == {"id": "11111111-1111-1111-1111-111111111111", "email": "owner@example.com"}


@pytest.mark.parametrize(
    "token",
    [
        "not-a-jwt",
        make_token(key=OTHER_KEY),  # wrong signature
        make_token(exp=int(time.time()) - 10),  # expired
        make_token(aud="something-else"),  # wrong audience
        make_token(iss="https://evil.example/auth/v1"),  # wrong issuer
        make_token(role="anon"),  # not a logged-in user
    ],
)
def test_me_rejects_bad_tokens(client: TestClient, token: str) -> None:
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_hs256_tokens_are_rejected(client: TestClient) -> None:
    claims = {"sub": "x", "aud": "authenticated", "role": "authenticated"}
    forged = jwt.encode(claims, "an-hmac-secret-that-is-long-enough-123", algorithm="HS256")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
