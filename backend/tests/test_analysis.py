import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from aivf_backend import assets as assets_module
from aivf_backend.analysis import analyse, palette_from_rgb, summarise_cuts
from aivf_backend.auth import CurrentUser, current_user
from aivf_backend.main import create_app
from aivf_backend.storage import LocalStorage

WS = "11111111-1111-1111-1111-111111111111"
ASSET = "33333333-3333-3333-3333-333333333333"
USER = CurrentUser(id="22222222-2222-2222-2222-222222222222", email="o@example.com", token="t")
needs_ffmpeg = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not installed")


def test_palette_groups_similar_colours() -> None:
    red, blue = bytes([250, 10, 10]), bytes([10, 10, 240])
    palette = palette_from_rgb(red * 75 + blue * 25, size=2)
    assert palette[0]["hex"] == "#fa0a0a" and palette[0]["share"] == 0.75
    assert palette[1]["hex"] == "#0a0af0"


def test_cut_summary() -> None:
    s = summarise_cuts([2.0, 4.0], 6.0)
    assert s["shots"] == 3 and s["average_shot_seconds"] == 2.0 and s["cuts_per_minute"] == 20.0


@pytest.fixture(scope="module")
def three_shots(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp("ref") / "three.mp4"
    colours = ["red", "blue", "green"]
    args: list[str] = []
    for c in colours:
        args += ["-f", "lavfi", "-i", f"color=c={c}:size=180x320:rate=24:duration=2"]
    subprocess.run(  # noqa: S603
        [  # noqa: S607
            "ffmpeg",
            "-v",
            "error",
            "-y",
            *args,
            "-filter_complex",
            "[0][1][2]concat=n=3:v=1:a=0",
            "-pix_fmt",
            "yuv420p",
            str(out),
        ],
        check=True,
    )
    return out


@needs_ffmpeg
def test_analyse_finds_cuts_shape_and_colours(three_shots: Path) -> None:
    t = analyse(three_shots)
    assert t["aspect_ratio"] == "9:16" and t["orientation"] == "vertical" and not t["has_audio"]
    assert t["pacing"]["shots"] == 3
    assert all(abs(a - b) < 0.2 for a, b in zip(t["pacing"]["cut_times"], [2.0, 4.0], strict=True))
    hexes = {p["hex"] for p in t["palette"][:3]}
    assert len(hexes) == 3


class FakeDb:
    def __init__(self, key: str, kind: str = "reference_video") -> None:
        self.asset = {"id": ASSET, "workspace_id": WS, "kind": kind, "status": "active", "storage_key": key}
        self.analyses: list[dict[str, Any]] = []

    def editable_workspace(self, user: CurrentUser) -> str:
        return WS

    def as_user(self, user: CurrentUser, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        return [self.asset] if table == "assets" else self.analyses

    def insert_as_service(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        self.analyses.append({"id": "a1", **row})
        return self.analyses[-1]

    def update_as_service(self, table: str, match: dict[str, str], changes: dict[str, Any]) -> int:
        self.analyses[0].update(changes)
        return 1


def client_for(db: FakeDb, storage: LocalStorage) -> TestClient:
    app = create_app()
    app.dependency_overrides[current_user] = lambda: USER
    app.dependency_overrides[assets_module.get_db] = lambda: db
    app.dependency_overrides[assets_module.get_storage] = lambda: storage
    return TestClient(app)


@needs_ffmpeg
def test_endpoint_stores_then_updates_analysis(tmp_path: Path, three_shots: Path) -> None:
    storage = LocalStorage(tmp_path / "assets")
    key = f"{WS}/reference_video/x.mp4"
    storage.path_for(key).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(three_shots, storage.path_for(key))
    db = FakeDb(key)
    client = client_for(db, storage)
    assert client.post(f"/api/assets/{ASSET}/analysis").status_code == 200
    assert client.post(f"/api/assets/{ASSET}/analysis").status_code == 200
    assert len(db.analyses) == 1 and db.analyses[0]["technical"]["pacing"]["shots"] == 3


def test_endpoint_refuses_non_reference_files(tmp_path: Path) -> None:
    client = client_for(FakeDb("k", kind="character_image"), LocalStorage(tmp_path / "assets"))
    assert client.post(f"/api/assets/{ASSET}/analysis").status_code == 400
    assert client.post("/api/assets/not-a-uuid/analysis").status_code == 404
