import uuid
from pathlib import Path

import pytest

from aivf_backend.storage import LocalStorage, StorageError

WS = uuid.UUID("11111111-1111-1111-1111-111111111111")


def test_keys_are_server_generated(tmp_path: Path) -> None:
    key = LocalStorage.make_key(WS, "reference_video", ".mp4")
    parts = key.split("/")
    assert parts[0] == str(WS) and parts[1] == "reference_video" and key.endswith(".mp4")


@pytest.mark.parametrize("bad", ["../etc/passwd", "/abs/path", "a/../../b", "a\\b", ""])
def test_path_traversal_is_refused(tmp_path: Path, bad: str) -> None:
    with pytest.raises(StorageError):
        LocalStorage(tmp_path).path_for(bad)


def test_symlink_escape_is_refused(tmp_path: Path) -> None:
    root = tmp_path / "root"
    root.mkdir()
    (root / "link").symlink_to(tmp_path)
    with pytest.raises(StorageError):
        LocalStorage(root).path_for("link/secret.txt")


@pytest.mark.parametrize("ext", [".exe/x", "mp4", ".m p4", ".toolongext"])
def test_bad_extensions_are_refused(ext: str) -> None:
    with pytest.raises(StorageError):
        LocalStorage.make_key(WS, "image", ext)


def test_finalize_never_overwrites(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    key = LocalStorage.make_key(WS, "image", ".png")
    first = storage.new_temp_path()
    first.write_bytes(b"one")
    storage.finalize(first, key)
    second = storage.new_temp_path()
    second.write_bytes(b"two")
    with pytest.raises(StorageError):
        storage.finalize(second, key)
    assert storage.path_for(key).read_bytes() == b"one"
