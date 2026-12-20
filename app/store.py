"""On-disk history, voice library and prompt library."""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .audio import pcm_duration, wav_info

PROMPT_MODES = ("design", "clone", "direction", "all")
MAX_PROMPT_CHARS = 2000
MAX_PROMPT_NAME = 40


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

    def delete_many(self, record_ids: list[str]) -> int:
        wanted = {item for item in record_ids if _safe_id(item)}
        if not wanted:
            return 0
        with self._lock:
            items = self._read()
            found = [item.get("id") for item in items if item.get("id") in wanted]
            if not found:
                return 0
            kept = [item for item in items if item.get("id") not in wanted]
            _atomic_write(self.index_path, {"items": kept})
            for record_id in found:
                self._audio_path(record_id).unlink(missing_ok=True)
            return len(found)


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
        rate, duration = wav_info(audio_bytes)
        record = {
            "id": voice_id,
            "name": name.strip()[:40] or "未命名音色",
            "transcript": transcript.strip(),
            "instruction": instruction.strip(),
            "created_at": _now(),
            "sample_rate": rate or sample_rate,
            "duration": round(duration, 2),
        }
        _atomic_write(directory / "meta.json", record)
        return record

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            items: list[dict[str, Any]] = []
            for directory in self.root.iterdir():
                meta = directory / "meta.json"
                if not directory.is_dir() or not meta.is_file():
                    continue
                try:
                    record = json.loads(meta.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    continue
                if "duration" not in record:
                    # Backfill metadata saved before durations were recorded.
                    audio = directory / "ref.wav"
                    if audio.is_file():
                        try:
                            rate, duration = wav_info(audio.read_bytes())
                        except OSError:
                            rate, duration = 0, 0.0
                        record["duration"] = round(duration, 2)
                        if not record.get("sample_rate"):
                            record["sample_rate"] = rate or 24000
                        try:
                            _atomic_write(meta, record)
                        except OSError:
                            pass
                items.append(record)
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

    def update(
        self,
        voice_id: str,
        *,
        name: str | None = None,
        transcript: str | None = None,
        instruction: str | None = None,
    ) -> dict[str, Any] | None:
        if not _safe_id(voice_id):
            return None
        with self._lock:
            meta = self._dir(voice_id) / "meta.json"
            if not meta.is_file():
                return None
            try:
                record = json.loads(meta.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return None
            if transcript is not None:
                transcript = transcript.strip()
                if not transcript:
                    raise ValueError("逐字文稿不能为空")
                record["transcript"] = transcript
            if name is not None:
                record["name"] = name.strip()[:40] or "未命名音色"
            if instruction is not None:
                record["instruction"] = instruction.strip()
            record["updated_at"] = _now()
            _atomic_write(meta, record)
            return record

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

    def delete_many(self, voice_ids: list[str]) -> int:
        removed = 0
        with self._lock:
            for voice_id in voice_ids:
                if self.delete(voice_id):
                    removed += 1
        return removed


def _prompt_mode(value: str | None) -> str:
    mode = (value or "all").strip().lower()
    if mode not in PROMPT_MODES:
        raise ValueError("未知的适用模式")
    return mode


def _prompt_text(value: str | None) -> str:
    content = (value or "").strip()
    if not content:
        raise ValueError("提示词内容不能为空")
    if len(content) > MAX_PROMPT_CHARS:
        raise ValueError(f"提示词太长（上限 {MAX_PROMPT_CHARS} 字）")
    return content


def _prompt_name(value: str | None, content: str) -> str:
    name = " ".join((value or "").split())[:MAX_PROMPT_NAME]
    if name:
        return name
    return " ".join(content.split())[:24]


class PromptStore:
    """Saved instruction prompts, kept in a single JSON index."""

    def __init__(self, data_dir: Path):
        self.index_path = data_dir / "prompts.json"
        self._lock = threading.RLock()
        if not self.index_path.exists():
            _atomic_write(self.index_path, {"items": []})

    def _read(self) -> list[dict[str, Any]]:
        try:
            payload = json.loads(self.index_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
        items = payload.get("items") if isinstance(payload, dict) else None
        if not isinstance(items, list):
            return []
        return [item for item in items if isinstance(item, dict)]

    def _write(self, items: list[dict[str, Any]]) -> None:
        _atomic_write(self.index_path, {"items": items})

    def _sorted(self, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return sorted(
            items,
            key=lambda item: item.get("updated_at") or item.get("created_at") or "",
            reverse=True,
        )

    def list(self, mode: str | None = None, query: str | None = None) -> list[dict[str, Any]]:
        if mode and mode != "all":
            mode = _prompt_mode(mode)
        else:
            mode = None
        needle = (query or "").strip().lower()
        with self._lock:
            items = self._read()
        result = []
        for item in items:
            if mode and item.get("mode") not in {mode, "all"}:
                continue
            if needle:
                haystack = f"{item.get('name', '')}\n{item.get('content', '')}".lower()
                if needle not in haystack:
                    continue
            result.append(item)
        return self._sorted(result)

    def get(self, prompt_id: str) -> dict[str, Any] | None:
        if not _safe_id(prompt_id):
            return None
        with self._lock:
            for item in self._read():
                if item.get("id") == prompt_id:
                    return item
        return None

    def add(self, *, name: str = "", content: str, mode: str = "all") -> dict[str, Any]:
        content = _prompt_text(content)
        mode = _prompt_mode(mode)
        now = _now()
        record = {
            "id": new_id(),
            "name": _prompt_name(name, content),
            "content": content,
            "mode": mode,
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            items = self._read()
            items.insert(0, record)
            self._write(items)
        return record

    def update(
        self,
        prompt_id: str,
        *,
        name: str | None = None,
        content: str | None = None,
        mode: str | None = None,
    ) -> dict[str, Any] | None:
        if not _safe_id(prompt_id):
            return None
        with self._lock:
            items = self._read()
            for item in items:
                if item.get("id") != prompt_id:
                    continue
                if content is not None:
                    item["content"] = _prompt_text(content)
                if mode is not None:
                    item["mode"] = _prompt_mode(mode)
                if name is not None:
                    item["name"] = _prompt_name(name, item.get("content", ""))
                item["updated_at"] = _now()
                self._write(items)
                return item
        return None

    def delete(self, prompt_id: str) -> bool:
        if not _safe_id(prompt_id):
            return False
        with self._lock:
            items = self._read()
            kept = [item for item in items if item.get("id") != prompt_id]
            if len(kept) == len(items):
                return False
            self._write(kept)
            return True

    def delete_many(self, prompt_ids: list[str]) -> int:
        wanted = {item for item in prompt_ids if _safe_id(item)}
        if not wanted:
            return 0
        with self._lock:
            items = self._read()
            kept = [item for item in items if item.get("id") not in wanted]
            removed = len(items) - len(kept)
            if removed:
                self._write(kept)
            return removed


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
