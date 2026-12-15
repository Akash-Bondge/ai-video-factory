import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from aivf_backend import assets as assets_module
from aivf_backend.auth import CurrentUser, current_user
from aivf_backend.main import create_app
from aivf_backend.storage import LocalStorage

pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not installed")
WS = "11111111-1111-1111-1111-111111111111"
USER = CurrentUser(id="22222222-2222-2222-2222-222222222222", email="o@example.com", token="t")


class FakeDb:
    """In-memory stand-in for Supabase; the user can edit workspace WS."""

    def __init__(self) -> None:
        self.assets: list[dict[str, Any]] = []

    def editable_workspace(self, user: CurrentUser) -> str:
        return WS

    def as_user(self, user: CurrentUser, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        if table == "projects":
            return []
        rows = self.assets
        for field in ("id", "sha256", "kind"):
            if field in params:
                rows = [r for r in rows if str(r[field]) == params[field].removeprefix("eq.")]
        return rows

    def update_as_service(self, table: str, match: dict[str, str], changes: dict[str, Any]) -> int:
        rows = [r for r in self.assets if r["id"] == match["id"]]
        for r in rows:
            r.update(changes)
        return len(rows)

    def insert_as_service(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        row = {**row, "id": f"00000000-0000-0000-0000-{len(self.assets) + 1:012d}", "status": "active"}
        self.assets.append(row)
        return row


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)  # noqa: S603, S607


@pytest.fixture(scope="module")
def samples(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    d = tmp_path_factory.mktemp("samples")
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=2:size=320x568:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine=duration=2",
        "-shortest",
        "-pix_fmt",
        "yuv420p",
        str(d / "clip.mp4"),
    )
    ffmpeg("-f", "lavfi", "-i", "testsrc=size=64x64", "-frames:v", "1", str(d / "pic.png"))
    (d / "fake.mp4").write_bytes(b"<html>not a video</html>")
    return {p.stem: p for p in d.iterdir()}


@pytest.fixture
def ctx(tmp_path: Path) -> tuple[TestClient, FakeDb, LocalStorage]:
    db, storage = FakeDb(), LocalStorage(tmp_path / "assets")
    app = create_app()
    app.dependency_overrides[current_user] = lambda: USER
    app.dependency_overrides[assets_module.get_db] = lambda: db
    app.dependency_overrides[assets_module.get_storage] = lambda: storage
    return TestClient(app), db, storage


def upload(client: TestClient, path: Path, kind: str, name: str | None = None) -> Any:
    with path.open("rb") as f:
        return client.post(
            "/api/assets",
            data={"kind": kind, "tags": "a, b, a"},
            files={"file": (name or path.name, f, "application/octet-stream")},
        )


def test_video_upload_is_checked_stored_and_recorded(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, storage = ctx
    r = upload(client, samples["clip"], "reference_video", name="../../evil name.mp4")
    assert r.status_code == 201, r.text
    row = db.assets[0]
    assert row["mime_type"] == "video/mp4" and row["width"] == 320 and row["height"] == 568
    assert 1.5 < row["duration_seconds"] < 2.5
    assert row["original_filename"] == "evil name.mp4"  # directory parts removed
    assert row["tags"] == ["a", "b"]
    assert storage.path_for(row["storage_key"]).is_file()
    assert storage.path_for(row["thumbnail_key"]).is_file()
    assert not any(storage.incoming.iterdir())  # no leftovers


def test_duplicate_upload_returns_existing(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, _ = ctx
    upload(client, samples["clip"], "reference_video")
    r = upload(client, samples["clip"], "reference_video")
    assert r.json()["duplicate"] is True and len(db.assets) == 1


def test_disguised_file_is_rejected(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, storage = ctx
    assert upload(client, samples["fake"], "reference_video").status_code == 415
    assert db.assets == [] and not any(storage.incoming.iterdir())


def test_image_is_not_accepted_as_video(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, _ = ctx
    assert upload(client, samples["pic"], "reference_video").status_code == 415
    assert upload(client, samples["pic"], "character_image").status_code == 201


def test_size_limit(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, db, _ = ctx
    monkeypatch.setitem(assets_module.KIND_RULES, "reference_video", ({"video"}, 1000))
    assert upload(client, samples["clip"], "reference_video").status_code == 413
    assert db.assets == []


def test_unknown_kind_rejected(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, _, _ = ctx
    assert upload(client, samples["pic"], "render").status_code == 400


def test_file_served_with_range(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, _ = ctx
    asset_id = upload(client, samples["clip"], "reference_video").json()["id"]
    r = client.get(f"/api/assets/{asset_id}/file", headers={"Range": "bytes=0-99"})
    assert r.status_code == 206 and len(r.content) == 100
    assert client.get(f"/api/assets/{asset_id}/thumbnail").headers["content-type"] == "image/jpeg"
    assert client.get("/api/assets/not-a-uuid/file").status_code == 404


def test_delete_requires_matching_title_then_removes_files(
    ctx: tuple[TestClient, FakeDb, LocalStorage], samples: dict[str, Path]
) -> None:
    client, db, storage = ctx
    asset_id = upload(client, samples["clip"], "reference_video").json()["id"]
    row = db.assets[0]
    files = [storage.path_for(row["storage_key"]), storage.path_for(row["thumbnail_key"])]
    r = client.request("DELETE", f"/api/assets/{asset_id}", json={"confirm_title": "wrong"})
    assert r.status_code == 400 and all(f.exists() for f in files)
    r = client.request("DELETE", f"/api/assets/{asset_id}", json={"confirm_title": row["title"]})
    assert r.status_code == 200 and r.json()["files_removed"] == 2
    assert row["status"] == "deleted" and not any(f.exists() for f in files)
    again = client.request("DELETE", f"/api/assets/{asset_id}", json={"confirm_title": row["title"]})
    assert again.status_code == 409
