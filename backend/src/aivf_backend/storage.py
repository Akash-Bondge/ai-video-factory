"""Local file storage confined to ASSETS_ROOT (spec section 13, file security).

Every stored file gets a server-generated key: <workspace>/<kind>/<yyyy>/<mm>/<uuid><ext>.
User-supplied names are never used in paths. Files are never overwritten.
"""

import os
import shutil
import uuid
from datetime import UTC, datetime
from pathlib import Path


class StorageError(Exception):
    pass


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self.root = root.expanduser().resolve()
        self.incoming = self.root / ".incoming"

    def ensure(self) -> None:
        for d in (self.root, self.incoming):
            d.mkdir(parents=True, exist_ok=True)
            os.chmod(d, 0o700)

    def new_temp_path(self) -> Path:
        self.ensure()
        return self.incoming / f"{uuid.uuid4().hex}.part"

    @staticmethod
    def make_key(workspace_id: uuid.UUID, kind: str, ext: str, *, suffix: str = "") -> str:
        if not ext.startswith(".") or not ext[1:].isalnum() or len(ext) > 6:
            raise StorageError("invalid file extension")
        if not kind.replace("_", "").isalnum():
            raise StorageError("invalid kind")
        now = datetime.now(UTC)
        return f"{workspace_id}/{kind}/{now:%Y}/{now:%m}/{uuid.uuid4().hex}{suffix}{ext}"

    def path_for(self, key: str) -> Path:
        """Resolve a storage key to a path, refusing anything outside the root."""
        if not key or key.startswith("/") or ".." in key.split("/") or "\\" in key:
            raise StorageError("invalid storage key")
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root) or path == self.root:
            raise StorageError("storage key escapes the storage root")
        return path

    def finalize(self, temp: Path, key: str) -> Path:
        """Move a completed upload into place. Never overwrites an existing file."""
        dest = self.path_for(key)
        if dest.exists():
            raise StorageError("refusing to overwrite an existing file")
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(temp), str(dest))
        os.chmod(dest, 0o600)
        return dest

    def free_space_gb(self) -> float:
        self.ensure()
        return shutil.disk_usage(self.root).free / 1024**3
