"""Runtime configuration.

Every value can be overridden with an environment variable or an entry in the
project's ``.env`` file (see ``.env.example``).
"""

from __future__ import annotations

import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    # Tolerate .env files saved by Windows PowerShell (ANSI/GBK or UTF-8 BOM):
    # only ASCII keys/values matter, a mangled comment must not crash startup.
    try:
        text = path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        text = path.read_text(encoding="utf-8-sig", errors="replace")
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _env_int(name: str, default: int) -> int:
    try:
        return int(_env(name) or default)
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    value = _env(name).lower()
    if not value:
        return default
    return value in {"1", "true", "yes", "on"}


def _env_list(name: str) -> list[str]:
    raw = _env(name)
    if not raw:
        return []
    # Accept both shell-style quoting and comma separated lists.
    import shlex

    try:
        return shlex.split(raw, posix=os.name != "nt")
    except ValueError:
        return [part.strip() for part in raw.split(",") if part.strip()]


def _path(name: str, default: str) -> Path:
    raw = _env(name) or default
    path = Path(raw).expanduser()
    if not path.is_absolute():
        path = ROOT / path
    return path


@dataclass
class Settings:
    engine: str = field(default_factory=lambda: (_env("BREEZE_ENGINE", "cpp") or "cpp").lower())
    host: str = field(default_factory=lambda: _env("BREEZE_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: _env_int("BREEZE_PORT", 7861))

    upstream_url: str = field(default_factory=lambda: _env("BREEZE_UPSTREAM_URL"))
    upstream_port: int = field(default_factory=lambda: _env_int("BREEZE_UPSTREAM_PORT", 8137))
    auto_start: bool = field(default_factory=lambda: _env_bool("BREEZE_AUTO_START", True))
    startup_timeout: int = field(default_factory=lambda: _env_int("BREEZE_STARTUP_TIMEOUT", 600))

    cpp_bin: Path = field(
        default_factory=lambda: _path(
            "BREEZE_CPP_BIN",
            "runtime/breeze-server.exe" if os.name == "nt" else "runtime/breeze-server",
        )
    )
    cpp_model: Path = field(
        default_factory=lambda: _path("BREEZE_CPP_MODEL", "models/breeze-tts-2-q8_0.gguf")
    )
    cpp_extra_args: list[str] = field(
        default_factory=lambda: _env_list("BREEZE_CPP_ARGS")
        or ["--chunk-max", "25", "--parallel", "1"]
    )

    pytorch_python: Path = field(
        default_factory=lambda: _path(
            "BREEZE_PYTORCH_PYTHON",
            ".venv-torch/Scripts/python.exe" if os.name == "nt" else ".venv-torch/bin/python",
        )
    )
    pytorch_repo: Path = field(
        default_factory=lambda: _path("BREEZE_PYTORCH_REPO", "vendor/breeze-tts")
    )
    pytorch_model: Path = field(
        default_factory=lambda: _path("BREEZE_PYTORCH_MODEL", "models/breeze-tts-2")
    )
    pytorch_extra_args: list[str] = field(
        default_factory=lambda: _env_list("BREEZE_PYTORCH_ARGS")
    )

    data_dir: Path = field(default_factory=lambda: _path("BREEZE_DATA_DIR", "data"))
    max_upload_mb: int = field(default_factory=lambda: _env_int("BREEZE_MAX_UPLOAD_MB", 40))
    history_limit: int = field(default_factory=lambda: _env_int("BREEZE_HISTORY_LIMIT", 200))
    default_instruction: str = field(
        default_factory=lambda: _env("BREEZE_DEFAULT_INSTRUCTION", "Speak clearly and naturally.")
    )

    def __post_init__(self) -> None:
        if self.engine not in {"cpp", "pytorch", "external"}:
            self.engine = "cpp"
        if self.engine == "external" and not self.upstream_url:
            self.upstream_url = f"http://127.0.0.1:{self.upstream_port}"
        self.ffmpeg = shutil.which("ffmpeg")

    # ------------------------------------------------------------------ helpers
    @property
    def upstream(self) -> str:
        if self.engine == "external":
            return (self.upstream_url or "").rstrip("/")
        return f"http://127.0.0.1:{self.upstream_port}"

    @property
    def managed(self) -> bool:
        return self.engine != "external"

    @property
    def engine_label(self) -> str:
        return {
            "cpp": "GGUF · Vulkan",
            "pytorch": "PyTorch · CUDA",
            "external": "外部服务",
        }.get(self.engine, self.engine)

    @property
    def capabilities(self) -> dict[str, bool]:
        base = {
            "instruction": True,
            "reference": True,
            "cfg_scale": True,
            "seed": True,
            "temperature": False,
            "top_k": False,
            "top_p": False,
            "repetition_penalty": False,
            "max_new_tokens": False,
            "split_chars": False,
            "unload": False,
        }
        if self.engine in {"cpp", "external"}:
            base.update(
                temperature=True,
                top_k=True,
                top_p=True,
                repetition_penalty=True,
                max_new_tokens=True,
                split_chars=True,
                # The bundled v0.1.7 build predates /v1/unload and /v1/load.
                unload=False,
            )
        return base

    def model_status(self) -> dict[str, object]:
        if self.engine == "pytorch":
            path = self.pytorch_model
            present = (path / "config.json").is_file()
            size = 0
            if present:
                size = sum(item.stat().st_size for item in path.glob("*.safetensors"))
            return {
                "kind": "目录",
                "path": str(path),
                "present": present,
                "size_gb": round(size / 1e9, 2),
            }
        path = self.cpp_model
        present = path.is_file() and path.stat().st_size > 1024 * 1024
        size = path.stat().st_size if path.is_file() else 0
        return {
            "kind": "GGUF",
            "path": str(path),
            "present": present,
            "size_gb": round(size / 1e9, 2),
        }

    def public_config(self) -> dict[str, object]:
        model = self.model_status()
        return {
            "engine": self.engine,
            "engine_label": self.engine_label,
            "managed": self.managed,
            "host": self.host,
            "port": self.port,
            "upstream": self.upstream,
            "model": model,
            "capabilities": self.capabilities,
            "ffmpeg": bool(self.ffmpeg),
            "auto_start": self.auto_start,
            "data_dir": str(self.data_dir),
            "default_instruction": self.default_instruction,
            "can_start": self.managed and bool(model.get("present")),
        }


_load_env_file(ROOT / ".env")
settings = Settings()
