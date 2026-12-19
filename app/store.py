"""On-disk history and voice library."""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .audio import pcm_duration


def new_id() -> str:
    return f"{int(time.time() * 1000):x}-{secrets.token_hex(3)}"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _safe_id(value: str) -> str | None:
    """Only allow the ids this module generates (hex + dash)."""
    if not value or len(value) > 64:
        return None
    if any(char in value for char in "/\\") or value.startswith("."):
        return None
    return value


def _atomic_write(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


class HistoryStore:
    def __init__(self, data_dir: Path, limit: int = 200):
        self.root = data_dir / "history"
        self.index_path = data_dir / "history.json"
        self.limit = max(1, limit)
        self._lock = threading.RLock()
        self.root.mkdir(parents=True, exist_ok=True)
        if not self.index_path.exists():
            _atomic_write(self.index_path, {"items": []})

    def _read(self) -> list[dict[str, Any]]:
        try:
            return json.loads(self.index_path.read_text(encoding="utf-8")).get("items", [])
        except (OSError, ValueError):
            return []

    def add(self, record: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            items = self._read()
            items.insert(0, record)
            removed = items[self.limit :]
            items = items[: self.limit]
            _atomic_write(self.index_path, {"items": items})
            for entry in removed:
                self._audio_path(entry["id"]).unlink(missing_ok=True)
        return record

    def add_audio(self, record_id: str, pcm: bytes, sample_rate: int) -> Path:
        from .audio import write_wav

        path = self._audio_path(record_id)
        write_wav(path, pcm, sample_rate)
        return path

    def _audio_path(self, record_id: str) -> Path:
        return self.root / f"{record_id}.wav"

    def list(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            return self._read()[: max(1, limit)]

    def get(self, record_id: str) -> dict[str, Any] | None:
        if not _safe_id(record_id):
            return None
        with self._lock:
            for item in self._read():
                if item.get("id") == record_id:
                    return item
        return None

    def audio_path(self, record_id: str) -> Path | None:
        if not _safe_id(record_id):
            return None
        path = self._audio_path(record_id)
        return path if path.is_file() else None

    def delete(self, record_id: str) -> bool:
        if not _safe_id(record_id):
            return False
        with self._lock:
            items = self._read()
            kept = [item for item in items if item.get("id") != record_id]
            if len(kept) == len(items):
                return False
            _atomic_write(self.index_path, {"items": kept})
            self._audio_path(record_id).unlink(missing_ok=True)
            return True


class VoiceStore:
    def __init__(self, data_dir: Path):
        self.root = data_dir / "voices"
        self.root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()

    def _dir(self, voice_id: str) -> Path:
        return self.root / voice_id

    def add(
        self,
        *,
        name: str,
        transcript: str,
        instruction: str,
        audio_bytes: bytes,
        sample_rate: int = 24000,
    ) -> dict[str, Any]:
        voice_id = new_id()
        directory = self._dir(voice_id)
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "ref.wav").write_bytes(audio_bytes)
        record = {
            "id": voice_id,
            "name": name.strip() or "未命名音色",
            "transcript": transcript.strip(),
            "instruction": instruction.strip(),
            "created_at": _now(),
            "sample_rate": sample_rate,
        }
        _atomic_write(directory / "meta.json", record)
        return record

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            items: list[dict[str, Any]] = []
            for directory in self.root.iterdir():
                meta = directory / "meta.json"
                if directory.is_dir() and meta.is_file():
                    try:
                        items.append(json.loads(meta.read_text(encoding="utf-8")))
                    except (OSError, ValueError):
                        continue
        return sorted(items, key=lambda item: item.get("created_at", ""), reverse=True)

    def get(self, voice_id: str) -> dict[str, Any] | None:
        if not voice_id or "/" in voice_id or "\\" in voice_id or voice_id.startswith("."):
            return None
        meta = self._dir(voice_id) / "meta.json"
        if not meta.is_file():
            return None
        try:
            return json.loads(meta.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    def audio_path(self, voice_id: str) -> Path | None:
        if not _safe_id(voice_id):
            return None
        path = self._dir(voice_id) / "ref.wav"
        return path if path.is_file() else None

    def delete(self, voice_id: str) -> bool:
        if not _safe_id(voice_id):
            return False
        directory = self._dir(voice_id)
        if not directory.is_dir():
            return False
        for item in directory.iterdir():
            item.unlink(missing_ok=True)
        directory.rmdir()
        return True


def history_record(
    *,
    request_id: str,
    text: str,
    instruction: str,
    mode: str,
    voice_name: str,
    params: dict[str, Any],
    sample_rate: int,
    pcm: bytes,
    elapsed: float,
    aborted: bool,
) -> dict[str, Any]:
    return {
        "id": request_id,
        "created_at": _now(),
        "text": text,
        "instruction": instruction,
        "mode": mode,
        "voice_name": voice_name,
        "params": params,
        "sample_rate": sample_rate,
        "duration": round(pcm_duration(pcm, sample_rate), 2),
        "bytes": len(pcm),
        "elapsed": round(elapsed, 2),
        "aborted": aborted,
    }
