"""Technical analysis of reference videos with the local FFmpeg (spec §6). Nothing leaves the Mac.

Measures what a machine can measure reliably: duration, shape, frame rate, cuts (and so shot length
and pacing) and the dominant colours. Everything that needs judgement (story, camera, mood) is left
to the owner's manual analysis.
"""

import re
import subprocess  # noqa: S404 - fixed argument lists, no shell
import uuid
from datetime import UTC, datetime
from fractions import Fraction
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status

from .assets import get_db, get_storage
from .auth import CurrentUser, current_user
from .db import Db
from .media import MediaError, _bin, _ffprobe
from .storage import LocalStorage, StorageError

router = APIRouter(prefix="/api/assets", tags=["analysis"])

MAX_SECONDS = 30 * 60
CUT_THRESHOLD = 0.3
MAX_CUTS_STORED = 500
PALETTE_SIZE = 6
_PTS = re.compile(r"pts_time:([0-9.]+)")


def _ratio_label(width: int, height: int) -> str:
    if not width or not height:
        return "unknown"
    r = Fraction(width, height).limit_denominator(30)
    for label, target in (("9:16", 9 / 16), ("16:9", 16 / 9), ("1:1", 1.0), ("4:5", 4 / 5), ("4:3", 4 / 3)):
        if abs(width / height - target) < 0.02:
            return label
    return f"{r.numerator}:{r.denominator}"


def _fps(stream: dict[str, Any]) -> float | None:
    raw = str(stream.get("avg_frame_rate") or stream.get("r_frame_rate") or "0/0")
    try:
        num, den = (int(x) for x in raw.split("/"))
        return round(num / den, 2) if den else None
    except ValueError:
        return None


def detect_cuts(path: Path, timeout: int = 600) -> list[float]:
    """Timestamps (seconds) where the picture changes sharply, measured on a small copy of each frame."""
    result = subprocess.run(  # noqa: S603
        [
            _bin("ffmpeg"),
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-an",
            "-sn",
            "-vf",
            f"scale=160:-2,select='gt(scene,{CUT_THRESHOLD})',showinfo",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode != 0:
        raise MediaError("cut detection failed")
    return [round(float(m), 2) for m in _PTS.findall(result.stderr.decode(errors="replace"))]


def dominant_colours(
    path: Path, duration: float, samples: int = 24, timeout: int = 300
) -> list[dict[str, Any]]:
    """Most common colours across evenly spaced frames, as hex with their share of the picture."""
    w, h = 32, 18
    rate = max(samples / max(duration, 1.0), 0.01)
    result = subprocess.run(  # noqa: S603
        [
            _bin("ffmpeg"),
            "-hide_banner",
            "-nostats",
            "-i",
            str(path),
            "-an",
            "-sn",
            "-vf",
            f"fps={rate:.4f},scale={w}:{h}:flags=area",
            "-frames:v",
            str(samples),
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-",
        ],
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if result.returncode != 0 or not result.stdout:
        raise MediaError("colour sampling failed")
    return palette_from_rgb(result.stdout)


def palette_from_rgb(data: bytes, size: int = PALETTE_SIZE) -> list[dict[str, Any]]:
    """Bucket pixels coarsely (8 levels per channel); return the largest buckets' average colours."""
    buckets: dict[int, list[int]] = {}
    total = len(data) // 3
    for i in range(0, total * 3, 3):
        r, g, b = data[i], data[i + 1], data[i + 2]
        key = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5)
        acc = buckets.setdefault(key, [0, 0, 0, 0])
        acc[0] += r
        acc[1] += g
        acc[2] += b
        acc[3] += 1
    top = sorted(buckets.values(), key=lambda a: a[3], reverse=True)[:size]
    return [
        {
            "hex": f"#{a[0] // a[3]:02x}{a[1] // a[3]:02x}{a[2] // a[3]:02x}",
            "share": round(a[3] / total, 3),
        }
        for a in top
    ]


def summarise_cuts(cuts: list[float], duration: float) -> dict[str, Any]:
    edges = [0.0, *[c for c in cuts if 0 < c < duration], duration]
    shots = [round(b - a, 2) for a, b in zip(edges, edges[1:], strict=False) if b - a > 0.05]
    return {
        "shots": len(shots),
        "average_shot_seconds": round(sum(shots) / len(shots), 2) if shots else None,
        "shortest_shot_seconds": min(shots) if shots else None,
        "longest_shot_seconds": max(shots) if shots else None,
        "cuts_per_minute": round(len(cuts) / (duration / 60), 1) if duration else None,
        "cut_times": cuts[:MAX_CUTS_STORED],
    }


def analyse(path: Path) -> dict[str, Any]:
    probe = _ffprobe(path)
    raw_streams = probe.get("streams")
    streams: list[dict[str, Any]] = raw_streams if isinstance(raw_streams, list) else []
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video is None:
        raise MediaError("no video stream")
    raw_fmt = probe.get("format")
    fmt: dict[str, Any] = raw_fmt if isinstance(raw_fmt, dict) else {}
    duration = float(fmt.get("duration") or video.get("duration") or 0)
    if duration <= 0:
        raise MediaError("unknown duration")
    if duration > MAX_SECONDS:
        raise MediaError(f"videos longer than {MAX_SECONDS // 60} minutes are not analysed")
    width, height = int(video.get("width") or 0), int(video.get("height") or 0)
    rotation = 0
    for side in video.get("side_data_list") or []:
        if isinstance(side, dict) and "rotation" in side:
            rotation = abs(int(side["rotation"]))
    if rotation in (90, 270):
        width, height = height, width
    cuts = detect_cuts(path)
    return {
        "duration_seconds": round(duration, 2),
        "width": width,
        "height": height,
        "aspect_ratio": _ratio_label(width, height),
        "orientation": "vertical" if height > width else "horizontal" if width > height else "square",
        "frame_rate": _fps(video),
        "has_audio": any(s.get("codec_type") == "audio" for s in streams),
        "pacing": summarise_cuts(cuts, duration),
        "palette": dominant_colours(path, duration),
        "method": f"ffmpeg scene score > {CUT_THRESHOLD}; colours from 24 sampled frames",
    }


@router.post("/{asset_id}/analysis")
def analyse_reference(
    asset_id: str,
    user: Annotated[CurrentUser, Depends(current_user)],
    db: Annotated[Db, Depends(get_db)],
    storage: Annotated[LocalStorage, Depends(get_storage)],
) -> dict[str, Any]:
    """Measure a reference video and store the facts on its analysis (created if missing)."""
    try:
        uuid.UUID(asset_id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from exc
    rows = db.as_user(
        user, "assets", {"select": "id,workspace_id,kind,status,storage_key", "id": f"eq.{asset_id}"}
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    asset = rows[0]
    if asset["kind"] != "reference_video":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only reference videos can be analysed")
    if asset["status"] == "deleted":
        raise HTTPException(status.HTTP_410_GONE, "The file was deleted")
    if str(asset["workspace_id"]) != db.editable_workspace(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You cannot edit this workspace")
    try:
        path = storage.path_for(asset["storage_key"])
    except StorageError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from exc
    if not path.is_file():
        raise HTTPException(status.HTTP_410_GONE, "File is missing from storage")
    try:
        technical = analyse(path)
    except (MediaError, subprocess.TimeoutExpired) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Analysis failed: {exc}") from exc

    changes = {"technical": technical, "technical_at": datetime.now(UTC).isoformat()}
    existing = db.as_user(user, "reference_analyses", {"select": "id", "asset_id": f"eq.{asset_id}"})
    if existing:
        db.update_as_service("reference_analyses", {"id": existing[0]["id"]}, changes)
    else:
        db.insert_as_service("reference_analyses", {"asset_id": asset_id, "created_by": user.id, **changes})
    return technical
