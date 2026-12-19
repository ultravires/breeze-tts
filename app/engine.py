"""Lifecycle and HTTP bridge for the Breeze TTS 2 inference server.

Three modes share one interface:

* ``cpp``      - spawn the Breeze-TTS-2.cpp ``breeze-server`` binary (Vulkan).
* ``pytorch``  - spawn the official ``python -m breeze_infer.api`` server.
* ``external`` - attach to an already running server at ``BREEZE_UPSTREAM_URL``.

Everything above this layer talks to the engine through the same streaming
``POST /v1/audio/speech`` contract (headerless 16-bit PCM).
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

import httpx

from .config import Settings

MAX_LOG_LINES = 400
MAX_LOG_BYTES = 2_000_000


class EngineError(Exception):
    def __init__(self, message: str, status: int = 503):
        super().__init__(message)
        self.message = message
        self.status = status


class EngineManager:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._state = "stopped"
        self._detail = "尚未启动"
        self._sample_rate = 24000
        self._loaded = False
        self._process: asyncio.subprocess.Process | None = None
        self._reader: asyncio.Task[None] | None = None
        self._ready_task: asyncio.Task[None] | None = None
        self._client: httpx.AsyncClient | None = None
        self._lock = asyncio.Lock()
        self._log: deque[str] = deque(maxlen=MAX_LOG_LINES)
        self._started_at: float | None = None

    # ------------------------------------------------------------------ status
    @property
    def state(self) -> str:
        return self._state

    @property
    def sample_rate(self) -> int:
        return self._sample_rate

    def status(self) -> dict[str, Any]:
        return {
            "engine": self.settings.engine,
            "engine_label": self.settings.engine_label,
            "state": self._state,
            "detail": self._detail,
            "sample_rate": self._sample_rate,
            "loaded": self._loaded,
            "upstream": self.settings.upstream,
            "managed": self.settings.managed,
            "pid": self._process.pid if self._process else None,
            "uptime": round(time.time() - self._started_at, 1) if self._started_at else None,
            "model": self.settings.model_status(),
            "capabilities": self.settings.capabilities,
            "logs": list(self._log)[-60:],
        }

    def _append_log(self, line: str) -> None:
        if not line:
            return
        self._log.append(line)
        path = self.settings.data_dir / "logs" / "engine.log"
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.is_file() and path.stat().st_size > MAX_LOG_BYTES:
                path.unlink()
            with path.open("a", encoding="utf-8") as handle:
                handle.write(time.strftime("%H:%M:%S ") + line + "\n")
        except OSError:
            pass

    # ------------------------------------------------------------------ client
    def _http(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(connect=5.0, read=None, write=60.0, pool=5.0),
                limits=httpx.Limits(max_connections=8),
            )
        return self._client

    async def _health(self) -> dict[str, Any] | None:
        try:
            response = await self._http().get(f"{self.settings.upstream}/health", timeout=3.0)
            payload = response.json()
        except (httpx.HTTPError, ValueError):
            return None
        if response.status_code != 200:
            if payload.get("status") == "loading":
                return {"status": "loading", "sample_rate": self._sample_rate}
            return None
        return payload

    # ------------------------------------------------------------------ start
    async def start(self) -> None:
        async with self._lock:
            if self._state == "ready":
                health = await self._health()
                if health:
                    return
            if self._state == "starting":
                return
            await self._start_locked()

    async def _start_locked(self) -> None:
        model = self.settings.model_status()
        if self.settings.managed and not model["present"]:
            self._state = "error"
            self._detail = "模型文件不存在，请先运行下载脚本"
            return

        # Show "starting" immediately: the health probe below can take a few
        # seconds on Windows, and the UI should not flash "stopped".
        if self._state != "starting":
            self._state = "starting"
            self._detail = "正在启动推理服务…"

        # Attach to a server that is already up instead of spawning a duplicate.
        health = await self._health()
        if health and health.get("status") == "ok":
            self._state = "ready"
            self._detail = "已连接到运行中的推理服务"
            self._sample_rate = int(health.get("sample_rate") or 24000)
            self._loaded = bool(health.get("loaded", True))
            self._started_at = time.time()
            return

        if not self.settings.managed:
            self._state = "error"
            self._detail = "无法连接外部推理服务"
            return

        # A process we spawned may simply still be warming up (health can time
        # out on a busy GPU). Reuse it instead of binding the port twice.
        if self._process and self._process.returncode is None:
            self._state = "starting"
            self._detail = "正在等待推理服务就绪…"
            if not (self._ready_task and not self._ready_task.done()):
                self._ready_task = asyncio.create_task(self._wait_ready())
            return

        command = self._build_command()
        if command is None:
            return

        self._state = "starting"
        self._detail = "正在启动推理服务…"
        self._append_log(f"$ {' '.join(str(part) for part in command)}")

        creationflags = 0
        if os.name == "nt":
            creationflags = subprocess.CREATE_NO_WINDOW  # type: ignore[attr-defined]

        env = os.environ.copy()
        env.setdefault("PYTHONUNBUFFERED", "1")
        env.setdefault("HF_ENDPOINT", "https://hf-mirror.com")

        cwd = self.settings.pytorch_repo if self.settings.engine == "pytorch" else None
        try:
            self._process = await asyncio.create_subprocess_exec(
                *[str(part) for part in command],
                cwd=str(cwd) if cwd else None,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                creationflags=creationflags,
                env=env,
            )
        except OSError as exc:
            self._state = "error"
            self._detail = f"无法启动推理进程：{exc}"
            self._append_log(self._detail)
            return

        self._reader = asyncio.create_task(self._read_output())
        # Wait in the background so HTTP callers get a fast "starting" answer
        # and the UI can show progress.
        self._ready_task = asyncio.create_task(self._wait_ready())

    def _build_command(self) -> list[str] | None:
        settings = self.settings
        if settings.engine == "cpp":
            binary = settings.cpp_bin
            if not binary.is_file():
                self._state = "error"
                self._detail = f"找不到 breeze-server：{binary}"
                return None
            return [
                str(binary),
                str(settings.cpp_model),
                "--host",
                "127.0.0.1",
                "--port",
                str(settings.upstream_port),
                *settings.cpp_extra_args,
            ]
        if settings.engine == "pytorch":
            python = settings.pytorch_python
            if not python.is_file():
                self._state = "error"
                self._detail = f"找不到 Python 环境：{python}"
                return None
            if not (settings.pytorch_repo / "breeze_infer").is_dir():
                self._state = "error"
                self._detail = f"找不到官方推理代码：{settings.pytorch_repo}"
                return None
            return [
                str(python),
                "-m",
                "breeze_infer.api",
                str(settings.pytorch_model),
                "--host",
                "127.0.0.1",
                "--port",
                str(settings.upstream_port),
                *settings.pytorch_extra_args,
            ]
        return None

    async def _read_output(self) -> None:
        process = self._process
        if not process or not process.stdout:
            return
        while True:
            line = await process.stdout.readline()
            if not line:
                break
            text = line.decode("utf-8", errors="replace").rstrip()
            if text:
                self._append_log(text)
                lowered = text.lower()
                if "error" in lowered and "0 error" not in lowered:
                    self._detail = text[:300]

    async def _wait_ready(self) -> None:
        deadline = time.monotonic() + self.settings.startup_timeout
        while time.monotonic() < deadline:
            if self._process and self._process.returncode is not None:
                self._state = "error"
                self._detail = f"推理进程已退出（代码 {self._process.returncode}），请查看日志"
                return
            health = await self._health()
            if health and health.get("status") == "ok":
                self._state = "ready"
                self._detail = "推理服务就绪"
                self._sample_rate = int(health.get("sample_rate") or 24000)
                self._loaded = bool(health.get("loaded", True))
                self._started_at = time.time()
                self._append_log(f"ready: sample_rate={self._sample_rate}")
                return
            await asyncio.sleep(1.0)
        self._state = "error"
        self._detail = "推理服务启动超时，请查看日志"

    # ------------------------------------------------------------------ stop
    async def stop(self) -> None:
        async with self._lock:
            process, self._process = self._process, None
            reader, self._reader = self._reader, None
            ready, self._ready_task = self._ready_task, None
            if reader:
                reader.cancel()
            if ready:
                ready.cancel()
            if process and process.returncode is None:
                self._append_log("stopping inference process")
                process.terminate()
                try:
                    await asyncio.wait_for(process.wait(), timeout=10)
                except asyncio.TimeoutError:
                    process.kill()
                    await process.wait()
            self._state = "stopped"
            self._detail = "已停止"
            self._loaded = False
            self._started_at = None

    async def restart(self) -> None:
        await self.stop()
        await self.start()

    async def close(self) -> None:
        await self.stop()
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    # ------------------------------------------------------------------ speech
    async def ensure_ready(self) -> None:
        if self._state == "ready":
            health = await self._health()
            if health:
                return
            self._state = "starting"
            self._detail = "推理服务无响应，正在重连…"
        if self._state in {"stopped", "error"} and self.settings.auto_start:
            await self.start()
        if self._state == "starting":
            if self._ready_task and not self._ready_task.done():
                await asyncio.shield(self._ready_task)
            else:
                await self._wait_ready()
        if self._state != "ready":
            raise EngineError(self._detail or "推理服务未就绪", 503)

    @asynccontextmanager
    async def open_speech(
        self,
        data: dict[str, str],
        files: dict[str, tuple[str, bytes, str]] | None = None,
    ) -> AsyncIterator[httpx.Response]:
        await self.ensure_ready()
        request = self._http().build_request(
            "POST",
            f"{self.settings.upstream}/v1/audio/speech",
            data=data,
            files=files,
        )
        try:
            response = await self._http().send(request, stream=True)
        except httpx.HTTPError as exc:
            raise EngineError(f"无法连接推理服务：{exc.__class__.__name__}", 503) from exc
        if response.status_code != 200:
            body = await response.aread()
            await response.aclose()
            message = self._error_message(body)
            raise EngineError(message, response.status_code)
        try:
            yield response
        finally:
            await response.aclose()

    @staticmethod
    def _error_message(body: bytes) -> str:
        try:
            payload = json.loads(body.decode("utf-8", errors="replace"))
        except ValueError:
            return body.decode("utf-8", errors="replace")[:300] or "推理服务返回错误"
        detail = payload.get("detail") or payload.get("error") or payload
        if isinstance(detail, list):
            detail = "; ".join(str(item) for item in detail)
        message = str(detail)
        mapping = {
            "busy": "推理引擎正忙，请稍后再试",
            "the model could not be loaded": "模型加载失败，请检查显存或日志",
            "An inference request is already running.": "推理引擎正忙，请稍后再试",
        }
        return mapping.get(message, message)

    async def unload(self) -> dict[str, Any]:
        return await self._post_admin("/v1/unload")

    async def load(self) -> dict[str, Any]:
        return await self._post_admin("/v1/load")

    async def _post_admin(self, path: str) -> dict[str, Any]:
        try:
            response = await self._http().post(f"{self.settings.upstream}{path}", timeout=30)
            payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise EngineError(f"操作失败：{exc.__class__.__name__}", 503) from exc
        if response.status_code != 200:
            raise EngineError(self._error_message(response.content), response.status_code)
        if path.endswith("unload"):
            self._loaded = False
        else:
            self._loaded = True
        return payload if isinstance(payload, dict) else {"ok": True}
