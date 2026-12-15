"""File type detection (magic bytes and ffprobe; client-declared types are never trusted) and thumbnails."""

import json
import shutil
import subprocess  # noqa: S404 - fixed argument lists, no shell
from dataclasses import dataclass, field
from pathlib import Path

IMAGE_SIGNATURES: list[tuple[bytes, int, str, str]] = [
    (b"\x89PNG\r\n\x1a\n", 0, "image/png", ".png"),
    (b"\xff\xd8\xff", 0, "image/jpeg", ".jpg"),
    (b"WEBP", 8, "image/webp", ".webp"),
]

VIDEO_FORMATS = {"mov,mp4,m4a,3gp,3g2,mj2": ("video/mp4", ".mp4"), "matroska,webm": ("video/webm", ".webm")}
AUDIO_FORMATS = {
    "mp3": ("audio/mpeg", ".mp3"),
    "wav": ("audio/wav", ".wav"),
    "mov,mp4,m4a,3gp,3g2,mj2": ("audio/mp4", ".m4a"),
    "flac": ("audio/flac", ".flac"),
    "ogg": ("audio/ogg", ".ogg"),
}


class MediaError(Exception):
    pass


@dataclass
class MediaInfo:
    category: str  # "image" | "video" | "audio"
    mime_type: str
    ext: str
    duration_seconds: float | None = None
    width: int | None = None
    height: int | None = None
    metadata: dict[str, object] = field(default_factory=dict)


def _bin(name: str) -> str:
    path = shutil.which(name) or str(Path.home() / ".local" / "bin" / name)
    if not Path(path).exists():
        raise MediaError(f"{name} is not installed")
    return path


def _sniff_image(path: Path) -> tuple[str, str] | None:
    head = path.open("rb").read(16)
    for sig, offset, mime, ext in IMAGE_SIGNATURES:
        if head[offset : offset + len(sig)] == sig and (mime != "image/webp" or head[:4] == b"RIFF"):
            return mime, ext
    return None


def _ffprobe(path: Path) -> dict[str, object]:
    result = subprocess.run(  # noqa: S603
        [_bin("ffprobe"), "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        capture_output=True,
        timeout=60,
        check=False,
    )
    if result.returncode != 0:
        raise MediaError("file could not be read as media")
    data: dict[str, object] = json.loads(result.stdout or b"{}")
    return data


def inspect(path: Path) -> MediaInfo:
    image = _sniff_image(path)
    probe = _ffprobe(path)
    streams = probe.get("streams") or []
    fmt = probe.get("format") or {}
    assert isinstance(streams, list) and isinstance(fmt, dict)  # noqa: S101
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt_name = str(fmt.get("format_name", ""))
    duration = float(fmt["duration"]) if fmt.get("duration") not in (None, "N/A") else None

    if image:
        mime, ext = image
        return MediaInfo(
            "image", mime, ext, width=video and video.get("width"), height=video and video.get("height")
        )
    if video and fmt_name in VIDEO_FORMATS and (duration or 0) > 0:
        mime, ext = VIDEO_FORMATS[fmt_name]
        return MediaInfo(
            "video",
            mime,
            ext,
            duration_seconds=duration,
            width=video.get("width"),
            height=video.get("height"),
            metadata={
                "video_codec": video.get("codec_name"),
                "frame_rate": video.get("avg_frame_rate"),
                "audio_codec": audio.get("codec_name") if audio else None,
            },
        )
    if audio and not video and fmt_name in AUDIO_FORMATS:
        mime, ext = AUDIO_FORMATS[fmt_name]
        return MediaInfo(
            "audio", mime, ext, duration_seconds=duration, metadata={"audio_codec": audio.get("codec_name")}
        )
    raise MediaError("unsupported file type")


def make_thumbnail(source: Path, dest: Path, info: MediaInfo) -> bool:
    if info.category not in ("image", "video"):
        return False
    seek = ["-ss", str(min(1.0, (info.duration_seconds or 0) / 2))] if info.category == "video" else []
    dest.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(  # noqa: S603
        [
            _bin("ffmpeg"),
            "-v",
            "error",
            *seek,
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-vf",
            "scale='min(480,iw)':-2",
            "-y",
            str(dest),
        ],
        capture_output=True,
        timeout=120,
        check=False,
    )
    return result.returncode == 0 and dest.exists()
