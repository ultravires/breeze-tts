"""Small audio helpers built on the standard library (and optional ffmpeg)."""

from __future__ import annotations

import io
import os
import subprocess
import wave
from pathlib import Path

WAV_MIME = "audio/wav"


def pcm16_to_wav(pcm: bytes, sample_rate: int = 24000, channels: int = 1) -> bytes:
    """Wrap headerless s16le PCM in a WAV container."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(2)
        handle.setframerate(sample_rate)
        handle.writeframes(pcm[: len(pcm) - (len(pcm) % 2)])
    return buffer.getvalue()


def write_wav(path: Path, pcm: bytes, sample_rate: int = 24000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(pcm16_to_wav(pcm, sample_rate))
    os.replace(tmp, path)


def pcm_duration(pcm: bytes, sample_rate: int = 24000, channels: int = 1) -> float:
    if sample_rate <= 0:
        return 0.0
    return len(pcm) / 2 / channels / sample_rate


def wav_info(data: bytes) -> tuple[int, float]:
    """Return (sample_rate, duration_seconds) for WAV bytes, or (0, 0.0)."""
    try:
        with wave.open(io.BytesIO(data), "rb") as handle:
            sample_rate = handle.getframerate()
            frames = handle.getnframes()
    except (wave.Error, EOFError, ValueError):
        return 0, 0.0
    if sample_rate <= 0:
        return 0, 0.0
    return sample_rate, frames / sample_rate


def convert_audio(
    source: Path,
    destination: Path,
    ffmpeg: str | None,
    *,
    sample_rate: int = 24000,
    mono: bool = True,
    codec: str = "pcm_s16le",
    bitrate: str | None = None,
) -> bool:
    """Convert with ffmpeg. Returns False when ffmpeg is unavailable or fails."""
    if not ffmpeg:
        return False
    destination.parent.mkdir(parents=True, exist_ok=True)
    command = [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(source),
    ]
    if mono:
        command += ["-ac", "1"]
    command += ["-ar", str(sample_rate)]
    if codec:
        command += ["-c:a", codec]
    if bitrate:
        command += ["-b:a", bitrate]
    command.append(str(destination))
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            timeout=120,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return result.returncode == 0 and destination.is_file() and destination.stat().st_size > 0


def prepare_reference(
    raw: bytes,
    suffix: str,
    target: Path,
    ffmpeg: str | None,
) -> tuple[bool, str]:
    """Store an uploaded reference clip as 24 kHz mono WAV when possible."""
    target.parent.mkdir(parents=True, exist_ok=True)
    suffix = suffix.lower() if suffix.startswith(".") else f".{suffix.lower()}"
    if not suffix:
        suffix = ".wav"
    staging = target.with_name(f"{target.stem}-source{suffix}")
    staging.write_bytes(raw)

    if ffmpeg:
        ok = convert_audio(staging, target, ffmpeg, sample_rate=24000)
        staging.unlink(missing_ok=True)
        if ok:
            return True, "已转换为 24 kHz 单声道 WAV"
        return False, "参考音频转换失败，请检查文件格式"

    if suffix == ".wav":
        os.replace(staging, target)
        return True, "已保存（未安装 ffmpeg，未做重采样）"
    return False, "服务器缺少 ffmpeg，参考音频请使用 WAV 格式"
