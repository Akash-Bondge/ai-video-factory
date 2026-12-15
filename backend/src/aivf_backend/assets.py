"""Upload and serve files. Uploads are streamed to disk, checked, then recorded in the database."""

import hashlib
import re
import uuid
from pathlib import Path
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Body, Depends, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse

from .auth import CurrentUser, current_user, http_client
from .config import Settings, get_settings
from .db import Db
from .media import MediaError, MediaInfo, inspect, make_thumbnail
from .storage import LocalStorage, StorageError

router = APIRouter(prefix="/api/assets", tags=["assets"])

CHUNK = 1024 * 1024
# Which detected file categories each kind accepts, and its size limit.
KIND_RULES: dict[str, tuple[set[str], int]] = {
    "reference_video": ({"video"}, 2 * 1024**3),
    "reference_image": ({"image"}, 25 * 1024**2),
    "character_image": ({"image"}, 25 * 1024**2),
    "audio": ({"audio"}, 300 * 1024**2),
}
SAFE_NAME = re.compile(r"[^A-Za-z0-9._ -]")


def get_storage(settings: Annotated[Settings, Depends(get_settings)]) -> LocalStorage:
    return LocalStorage(settings.assets_root)


def get_db(
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.Client, Depends(http_client)],
) -> Db:
    return Db(settings, client)


def _clean_tags(raw: str) -> list[str]:
    tags = [t.strip()[:40] for t in raw.split(",") if t.strip()]
    return list(dict.fromkeys(tags))[:30]


async def _receive(upload: UploadFile, dest: Path, limit: int) -> tuple[int, str]:
    digest, size = hashlib.sha256(), 0
    with dest.open("wb") as out:
        while chunk := await upload.read(CHUNK):
            size += len(chunk)
            if size > limit:
                raise HTTPException(
                    status.HTTP_413_CONTENT_TOO_LARGE, f"File is larger than {limit // 1024**2} MB"
                )
            digest.update(chunk)
            out.write(chunk)
    if size == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Empty file")
    return size, digest.hexdigest()


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_asset(
    user: Annotated[CurrentUser, Depends(current_user)],
    storage: Annotated[LocalStorage, Depends(get_storage)],
    db: Annotated[Db, Depends(get_db)],
    file: UploadFile,
    kind: Annotated[str, Form()],
    title: Annotated[str, Form(max_length=200)] = "",
    tags: Annotated[str, Form(max_length=1000)] = "",
    notes: Annotated[str, Form(max_length=5000)] = "",
    source_url: Annotated[str, Form(max_length=2000)] = "",
    project_id: Annotated[str, Form()] = "",
) -> dict[str, Any]:
    if kind not in KIND_RULES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported kind")
    if source_url and not re.match(r"^https?://", source_url):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Source URL must start with http:// or https://")
    allowed, limit = KIND_RULES[kind]

    workspace_id = db.editable_workspace(user)
    if project_id:
        try:
            uuid.UUID(project_id)
        except ValueError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid project") from exc
        if not db.as_user(user, "projects", {"select": "id", "id": f"eq.{project_id}"}):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Project not found")

    temp = storage.new_temp_path()
    stored: list[Path] = []
    try:
        size, sha = await _receive(file, temp, limit)
        try:
            info: MediaInfo = inspect(temp)
        except MediaError as exc:
            raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, str(exc)) from exc
        if info.category not in allowed:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"A {kind} must be a {'/'.join(allowed)} file"
            )

        existing = db.as_user(
            user, "assets", {"select": "id,title", "sha256": f"eq.{sha}", "kind": f"eq.{kind}"}
        )
        if existing:
            return {**existing[0], "duplicate": True}

        key = storage.make_key(uuid.UUID(workspace_id), kind, info.ext)
        stored.append(storage.finalize(temp, key))
        thumb_key = None
        candidate = storage.make_key(uuid.UUID(workspace_id), "thumbnails", ".jpg")
        if make_thumbnail(stored[0], storage.path_for(candidate), info):
            thumb_key = candidate
            stored.append(storage.path_for(candidate))

        original = SAFE_NAME.sub("_", Path(file.filename or "upload").name)[:255] or "upload"
        row = db.insert_as_service(
            "assets",
            {
                "workspace_id": workspace_id,
                "project_id": project_id or None,
                "kind": kind,
                "title": title.strip() or Path(original).stem[:200],
                "tags": _clean_tags(tags),
                "notes": notes,
                "source_url": source_url or None,
                "original_filename": original,
                "storage_key": key,
                "mime_type": info.mime_type,
                "size_bytes": size,
                "sha256": sha,
                "duration_seconds": info.duration_seconds,
                "width": info.width,
                "height": info.height,
                "thumbnail_key": thumb_key,
                "metadata": info.metadata,
                "created_by": user.id,
            },
        )
        stored.clear()  # recorded: keep the files
        return {"id": row["id"], "title": row["title"], "duplicate": False}
    except StorageError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    finally:
        temp.unlink(missing_ok=True)
        for path in stored:  # only files this request created and failed to record
            path.unlink(missing_ok=True)


def _serve(user: CurrentUser, db: Db, storage: LocalStorage, asset_id: str, thumbnail: bool) -> FileResponse:
    try:
        uuid.UUID(asset_id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from exc
    rows = db.as_user(
        user,
        "assets",
        {"select": "storage_key,thumbnail_key,mime_type,original_filename", "id": f"eq.{asset_id}"},
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    row = rows[0]
    key = row["thumbnail_key"] if thumbnail else row["storage_key"]
    if not key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No thumbnail")
    try:
        path = storage.path_for(key)
    except StorageError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from exc
    if not path.is_file():
        raise HTTPException(status.HTTP_410_GONE, "File is missing from storage")
    return FileResponse(
        path,
        media_type="image/jpeg" if thumbnail else row["mime_type"],
        headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"},
        content_disposition_type="inline",
        filename=None if thumbnail else row["original_filename"],
    )


@router.get("/{asset_id}/file")
def asset_file(
    asset_id: str,
    user: Annotated[CurrentUser, Depends(current_user)],
    db: Annotated[Db, Depends(get_db)],
    storage: Annotated[LocalStorage, Depends(get_storage)],
) -> FileResponse:
    return _serve(user, db, storage, asset_id, thumbnail=False)


@router.get("/{asset_id}/thumbnail")
def asset_thumbnail(
    asset_id: str,
    user: Annotated[CurrentUser, Depends(current_user)],
    db: Annotated[Db, Depends(get_db)],
    storage: Annotated[LocalStorage, Depends(get_storage)],
) -> FileResponse:
    return _serve(user, db, storage, asset_id, thumbnail=True)


@router.delete("/{asset_id}")
def delete_asset(
    asset_id: str,
    user: Annotated[CurrentUser, Depends(current_user)],
    db: Annotated[Db, Depends(get_db)],
    storage: Annotated[LocalStorage, Depends(get_storage)],
    confirm_title: Annotated[str, Body(embed=True, max_length=200)],
) -> dict[str, Any]:
    """Permanently remove a file after the owner typed its title to confirm. The database record is kept."""
    try:
        uuid.UUID(asset_id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from exc
    rows = db.as_user(
        user,
        "assets",
        {"select": "id,workspace_id,title,status,storage_key,thumbnail_key", "id": f"eq.{asset_id}"},
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    asset = rows[0]
    if str(asset["workspace_id"]) != db.editable_workspace(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You cannot delete files in this workspace")
    if asset["status"] == "deleted":
        raise HTTPException(status.HTTP_409_CONFLICT, "Already deleted")
    if confirm_title.strip() != asset["title"].strip():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The confirmation text does not match the file title"
        )

    # Mark first: if removing a file then fails, the worst case is an orphaned file, never a broken record.
    db.update_as_service("assets", {"id": asset_id}, {"status": "deleted"})
    removed: list[str] = []
    for key in (asset["storage_key"], asset["thumbnail_key"]):
        if not key:
            continue
        try:
            path = storage.path_for(key)
        except StorageError:
            continue
        if path.is_file():
            path.unlink()
            removed.append(key)
    return {"id": asset_id, "deleted": True, "files_removed": len(removed)}
