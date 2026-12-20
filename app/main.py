"""Breeze TTS Studio - FastAPI application."""

from __future__ import annotations

import asyncio
import io
import time
import uuid
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .audio import convert_audio, prepare_reference
from .config import ROOT, settings
from .engine import EngineError, EngineManager
from .store import HistoryStore, PromptStore, VoiceStore, history_record, new_id

WEB_DIR = ROOT / "web"
DATA_DIR = settings.data_dir
DATA_DIR.mkdir(parents=True, exist_ok=True)

history_store = HistoryStore(DATA_DIR, limit=settings.history_limit)
voice_store = VoiceStore(DATA_DIR)
prompt_store = PromptStore(DATA_DIR)
engine = EngineManager(settings)

MAX_TEXT_CHARS = 6000


class PromptPayload(BaseModel):
    name: str = ""
    content: str
    mode: str = "all"


class PromptPatch(BaseModel):
    name: str | None = None
    content: str | None = None
    mode: str | None = None


class VoicePatch(BaseModel):
    name: str | None = None
    transcript: str | None = None
    instruction: str | None = None


class BatchIds(BaseModel):
    ids: list[str] = Field(default_factory=list)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if settings.auto_start:
        app.state.startup_task = asyncio.create_task(engine.start())
    else:
        app.state.startup_task = None
    yield
    if settings.auto_start:
        await engine.close()
    else:
        await engine.stop()


app = FastAPI(title="Breeze TTS Studio", version="1.0.0", lifespan=lifespan)


# --------------------------------------------------------------------- helpers
def _error(message: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status)


def _clean_ids(ids: list[str]) -> list[str]:
    """Deduplicate ids, preserving order, and cap a single batch."""
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in ids[:500]:
        if not isinstance(item, str):
            continue
        value = item.strip()
        if value and value not in seen:
            seen.add(value)
            cleaned.append(value)
    return cleaned


def _engine_state() -> dict[str, Any]:
    payload = engine.status()
    payload.update(
        {
            "config": settings.public_config(),
            "history_count": len(history_store.list(limit=settings.history_limit)),
            "voices_count": len(voice_store.list()),
            "prompts_count": len(prompt_store.list()),
        }
    )
    return payload


async def _read_upload(upload: UploadFile | None) -> bytes | None:
    if upload is None or not upload.filename:
        return None
    limit = settings.max_upload_mb * 1024 * 1024
    payload = await upload.read(limit + 1)
    if len(payload) > limit:
        raise HTTPException(status_code=413, detail=f"文件超过 {settings.max_upload_mb} MB 上限")
    return payload


def _prepare_reference(raw: bytes, filename: str) -> bytes:
    suffix = Path(filename).suffix or ".wav"
    target = DATA_DIR / "tmp" / f"{uuid.uuid4().hex}.wav"
    ok, message = prepare_reference(raw, suffix, target, settings.ffmpeg)
    if not ok:
        raise HTTPException(status_code=400, detail=message)
    try:
        return target.read_bytes()
    finally:
        target.unlink(missing_ok=True)


def _build_payload(
    *,
    text: str,
    instruction: str,
    cfg_scale: float,
    seed: int,
    temperature: float,
    top_k: int,
    top_p: float,
    repetition_penalty: float,
    max_new_tokens: int,
    split_chars: int,
    ref_bytes: bytes | None,
    ref_text: str,
    voice_id: str,
) -> tuple[dict[str, str], dict[str, tuple[str, bytes, str]] | None, str, str]:
    """Return (form fields, files, reference transcript, voice name)."""
    text = (text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="请输入要朗读的文字")
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(status_code=400, detail=f"文字过长（上限 {MAX_TEXT_CHARS} 字）")

    voice_name = ""
    transcript = (ref_text or "").strip()

    if voice_id:
        if ref_bytes:
            raise HTTPException(status_code=400, detail="音色库和上传参考音频只能选择一种")
        voice = voice_store.get(voice_id)
        if not voice:
            raise HTTPException(status_code=404, detail="音色不存在")
        audio_path = voice_store.audio_path(voice_id)
        if not audio_path:
            raise HTTPException(status_code=404, detail="音色文件缺失")
        ref_bytes = audio_path.read_bytes()
        # The library transcript is the default; an explicit ref_text lets the
        # user correct it without re-saving the voice.
        transcript = transcript or voice.get("transcript", "")
        voice_name = voice.get("name", "")
        if not instruction:
            instruction = voice.get("instruction", "")

    if ref_bytes and not transcript:
        raise HTTPException(status_code=400, detail="请填写参考音频的逐字文稿，否则无法克隆")

    data: dict[str, str] = {"text": text, "seed": str(int(seed))}
    if instruction.strip():
        data["instruction"] = instruction.strip()
    if cfg_scale and cfg_scale != 1.0:
        data["cfg_scale"] = f"{float(cfg_scale):g}"
    capabilities = settings.capabilities
    if capabilities.get("temperature") and temperature and temperature > 0:
        data["temperature"] = f"{float(temperature):g}"
    if capabilities.get("top_k") and top_k and top_k > 0:
        data["top_k"] = str(int(top_k))
    if capabilities.get("top_p") and top_p and top_p > 0:
        data["top_p"] = f"{float(top_p):g}"
    if capabilities.get("repetition_penalty") and repetition_penalty and repetition_penalty > 0:
        data["repetition_penalty"] = f"{float(repetition_penalty):g}"
    if capabilities.get("max_new_tokens") and max_new_tokens and max_new_tokens > 0:
        data["max_new_tokens"] = str(int(max_new_tokens))
    if capabilities.get("split_chars") and split_chars is not None and split_chars >= 0:
        data["split_chars"] = str(int(split_chars))
    if ref_bytes:
        data["ref_text"] = transcript

    files = None
    if ref_bytes:
        files = {"ref_audio": ("reference.wav", ref_bytes, "audio/wav")}
    return data, files, transcript, voice_name


def _save_history(
    *,
    request_id: str,
    pcm: bytearray,
    sample_rate: int,
    started: float,
    text: str,
    instruction: str,
    mode: str,
    voice_name: str,
    params: dict[str, Any],
    aborted: bool,
) -> None:
    if not pcm:
        return
    history_store.add_audio(request_id, bytes(pcm), sample_rate)
    history_store.add(
        history_record(
            request_id=request_id,
            text=text,
            instruction=instruction,
            mode=mode,
            voice_name=voice_name,
            params=params,
            sample_rate=sample_rate,
            pcm=bytes(pcm),
            elapsed=time.time() - started,
            aborted=aborted,
        )
    )


# ----------------------------------------------------------------------- routes
@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {"status": "ok", "engine": engine.state}


@app.get("/api/config")
async def get_config() -> dict[str, Any]:
    return settings.public_config()


@app.get("/api/status")
async def get_status() -> dict[str, Any]:
    return _engine_state()


@app.post("/api/engine/{action}")
async def engine_action(action: str) -> Any:
    try:
        if action == "start":
            await engine.start()
        elif action == "stop":
            await engine.stop()
        elif action == "restart":
            await engine.restart()
        elif action == "unload":
            if not settings.capabilities.get("unload"):
                return _error("当前引擎不支持卸载")
            await engine.unload()
        elif action == "load":
            if not settings.capabilities.get("unload"):
                return _error("当前引擎不支持按需加载")
            await engine.load()
        else:
            return _error("未知操作", 404)
    except EngineError as exc:
        return _error(exc.message, exc.status)
    return _engine_state()


@app.post("/api/speech")
async def speech(
    text: str = Form(...),
    instruction: str = Form(""),
    cfg_scale: float = Form(1.0),
    seed: int = Form(42),
    temperature: float = Form(0),
    top_k: int = Form(0),
    top_p: float = Form(0),
    repetition_penalty: float = Form(0),
    max_new_tokens: int = Form(0),
    split_chars: int = Form(-1),
    ref_text: str = Form(""),
    voice_id: str = Form(""),
    mode: str = Form("design"),
    ref_audio: UploadFile | None = File(None),
) -> Any:
    try:
        raw = await _read_upload(ref_audio)
    except HTTPException as exc:
        return _error(str(exc.detail), exc.status_code)

    try:
        ref_bytes = _prepare_reference(raw, ref_audio.filename or "ref.wav") if raw else None
    except HTTPException as exc:
        return _error(str(exc.detail), exc.status_code)

    try:
        data, files, transcript, voice_name = _build_payload(
            text=text,
            instruction=instruction,
            cfg_scale=cfg_scale,
            seed=seed,
            temperature=temperature,
            top_k=top_k,
            top_p=top_p,
            repetition_penalty=repetition_penalty,
            max_new_tokens=max_new_tokens,
            split_chars=split_chars,
            ref_bytes=ref_bytes,
            ref_text=ref_text,
            voice_id=voice_id,
        )
    except HTTPException as exc:
        return _error(str(exc.detail), exc.status_code)

    request_id = new_id()
    started = time.time()
    cm = engine.open_speech(data, files)
    try:
        upstream = await cm.__aenter__()
    except EngineError as exc:
        return _error(exc.message, exc.status)
    except HTTPException as exc:
        return _error(str(exc.detail), exc.status_code)

    sample_rate = int(upstream.headers.get("X-Sample-Rate") or engine.sample_rate or 24000)
    pcm = bytearray()
    completed = False
    params = {
        "cfg_scale": cfg_scale,
        "seed": seed,
        "temperature": temperature,
        "top_k": top_k,
        "top_p": top_p,
        "repetition_penalty": repetition_penalty,
    }

    async def body() -> AsyncIterator[bytes]:
        nonlocal completed
        try:
            async for chunk in upstream.aiter_bytes():
                if chunk:
                    pcm.extend(chunk)
                    yield chunk
            completed = True
        finally:
            await cm.__aexit__(None, None, None)
            _save_history(
                request_id=request_id,
                pcm=pcm,
                sample_rate=sample_rate,
                started=started,
                text=data["text"],
                instruction=data.get("instruction", ""),
                mode=mode,
                voice_name=voice_name,
                params=params,
                aborted=not completed,
            )

    return StreamingResponse(
        body(),
        media_type="audio/pcm",
        headers={
            "X-Sample-Rate": str(sample_rate),
            "X-Sample-Format": "s16le",
            "X-Request-Id": request_id,
            "Cache-Control": "no-store",
        },
    )


@app.post("/api/speech/wav")
async def speech_wav(
    text: str = Form(...),
    instruction: str = Form(""),
    cfg_scale: float = Form(1.0),
    seed: int = Form(42),
    temperature: float = Form(0),
    top_k: int = Form(0),
    top_p: float = Form(0),
    repetition_penalty: float = Form(0),
    max_new_tokens: int = Form(0),
    split_chars: int = Form(-1),
    ref_text: str = Form(""),
    voice_id: str = Form(""),
    mode: str = Form("design"),
    ref_audio: UploadFile | None = File(None),
) -> Any:
    raw = await _read_upload(ref_audio)
    ref_bytes = _prepare_reference(raw, ref_audio.filename or "ref.wav") if raw else None
    data, files, _transcript, voice_name = _build_payload(
        text=text,
        instruction=instruction,
        cfg_scale=cfg_scale,
        seed=seed,
        temperature=temperature,
        top_k=top_k,
        top_p=top_p,
        repetition_penalty=repetition_penalty,
        max_new_tokens=max_new_tokens,
        split_chars=split_chars,
        ref_bytes=ref_bytes,
        ref_text=ref_text,
        voice_id=voice_id,
    )

    request_id = new_id()
    started = time.time()
    pcm = bytearray()
    sample_rate = engine.sample_rate or 24000
    try:
        async with engine.open_speech(data, files) as upstream:
            sample_rate = int(upstream.headers.get("X-Sample-Rate") or sample_rate)
            async for chunk in upstream.aiter_bytes():
                if chunk:
                    pcm.extend(chunk)
    except EngineError as exc:
        return _error(exc.message, exc.status)

    _save_history(
        request_id=request_id,
        pcm=pcm,
        sample_rate=sample_rate,
        started=started,
        text=data["text"],
        instruction=data.get("instruction", ""),
        mode=mode,
        voice_name=voice_name,
        params={"cfg_scale": cfg_scale, "seed": seed},
        aborted=False,
    )
    from .audio import pcm16_to_wav

    wav = pcm16_to_wav(bytes(pcm), sample_rate)
    return Response(
        content=wav,
        media_type="audio/wav",
        headers={
            "Content-Disposition": f'attachment; filename="breeze-{request_id}.wav"',
            "X-Request-Id": request_id,
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/history")
async def list_history(limit: int = 50) -> dict[str, Any]:
    return {"items": history_store.list(limit=min(max(limit, 1), 200))}


@app.get("/api/history/{record_id}/wav")
async def history_wav(record_id: str) -> Any:
    path = history_store.audio_path(record_id)
    if not path:
        raise HTTPException(status_code=404, detail="记录不存在")
    return FileResponse(path, media_type="audio/wav", filename=f"breeze-{record_id}.wav")


@app.get("/api/history/{record_id}/mp3")
async def history_mp3(record_id: str) -> Any:
    source = history_store.audio_path(record_id)
    if not source:
        raise HTTPException(status_code=404, detail="记录不存在")
    if not settings.ffmpeg:
        raise HTTPException(status_code=400, detail="服务器未安装 ffmpeg，无法导出 MP3")
    target = DATA_DIR / "cache" / f"{record_id}.mp3"
    if not target.is_file():
        ok = convert_audio(
            source, target, settings.ffmpeg, sample_rate=24000, codec="libmp3lame", bitrate="128k"
        )
        if not ok:
            raise HTTPException(status_code=500, detail="MP3 转换失败")
    return FileResponse(target, media_type="audio/mpeg", filename=f"breeze-{record_id}.mp3")


@app.delete("/api/history/{record_id}")
async def delete_history(record_id: str) -> dict[str, Any]:
    removed = history_store.delete(record_id)
    if not removed:
        raise HTTPException(status_code=404, detail="记录不存在")
    (DATA_DIR / "cache" / f"{record_id}.mp3").unlink(missing_ok=True)
    return {"ok": True}


@app.post("/api/history/batch/delete")
async def delete_history_batch(payload: BatchIds) -> dict[str, Any]:
    ids = _clean_ids(payload.ids)
    removed = history_store.delete_many(ids)
    for record_id in ids:
        (DATA_DIR / "cache" / f"{record_id}.mp3").unlink(missing_ok=True)
    return {"ok": True, "deleted": removed, "requested": len(ids)}


@app.post("/api/history/batch/wav")
async def history_batch_wav(payload: BatchIds) -> Any:
    ids = _clean_ids(payload.ids)
    files: list[tuple[str, Path]] = []
    for record_id in ids:
        path = history_store.audio_path(record_id)
        if path:
            files.append((record_id, path))
    if not files:
        return _error("所选记录没有可导出的音频", 404)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for record_id, path in files:
            archive.write(path, arcname=f"breeze-{record_id}.wav")
    filename = f"breeze-history-{int(time.time())}.zip"
    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/voices")
async def list_voices() -> dict[str, Any]:
    return {"items": voice_store.list()}


@app.post("/api/voices")
async def create_voice(
    name: str = Form(""),
    transcript: str = Form(...),
    instruction: str = Form(""),
    audio: UploadFile | None = File(None),
) -> Any:
    raw = await _read_upload(audio)
    if not raw:
        raise HTTPException(status_code=400, detail="请上传参考音频")
    if not transcript.strip():
        raise HTTPException(status_code=400, detail="请填写参考音频的逐字文稿")
    wav_bytes = _prepare_reference(raw, audio.filename or "ref.wav")
    record = voice_store.add(
        name=name,
        transcript=transcript,
        instruction=instruction,
        audio_bytes=wav_bytes,
    )
    return record


@app.get("/api/voices/{voice_id}/audio")
async def voice_audio(voice_id: str) -> Any:
    path = voice_store.audio_path(voice_id)
    if not path:
        raise HTTPException(status_code=404, detail="音色不存在")
    return FileResponse(path, media_type="audio/wav")


@app.patch("/api/voices/{voice_id}")
async def update_voice(voice_id: str, payload: VoicePatch) -> Any:
    try:
        record = voice_store.update(
            voice_id,
            name=payload.name,
            transcript=payload.transcript,
            instruction=payload.instruction,
        )
    except ValueError as exc:
        return _error(str(exc))
    if not record:
        return _error("音色不存在", 404)
    return record


@app.delete("/api/voices/{voice_id}")
async def delete_voice(voice_id: str) -> dict[str, Any]:
    if not voice_store.delete(voice_id):
        raise HTTPException(status_code=404, detail="音色不存在")
    return {"ok": True}


@app.post("/api/voices/batch/delete")
async def delete_voices_batch(payload: BatchIds) -> dict[str, Any]:
    ids = _clean_ids(payload.ids)
    removed = voice_store.delete_many(ids)
    return {"ok": True, "deleted": removed, "requested": len(ids)}


@app.get("/api/prompts")
async def list_prompts(mode: str = "", q: str = "") -> Any:
    try:
        items = prompt_store.list(mode=mode or None, query=q or None)
    except ValueError as exc:
        return _error(str(exc))
    return {"items": items}


@app.post("/api/prompts")
async def create_prompt(payload: PromptPayload) -> Any:
    try:
        return prompt_store.add(name=payload.name, content=payload.content, mode=payload.mode)
    except ValueError as exc:
        return _error(str(exc))


@app.put("/api/prompts/{prompt_id}")
async def update_prompt(prompt_id: str, payload: PromptPatch) -> Any:
    try:
        record = prompt_store.update(
            prompt_id,
            name=payload.name,
            content=payload.content,
            mode=payload.mode,
        )
    except ValueError as exc:
        return _error(str(exc))
    if not record:
        return _error("提示词不存在", 404)
    return record


@app.delete("/api/prompts/{prompt_id}")
async def delete_prompt(prompt_id: str) -> Any:
    if not prompt_store.delete(prompt_id):
        return _error("提示词不存在", 404)
    return {"ok": True}


@app.post("/api/prompts/batch/delete")
async def delete_prompts_batch(payload: BatchIds) -> dict[str, Any]:
    ids = _clean_ids(payload.ids)
    removed = prompt_store.delete_many(ids)
    return {"ok": True, "deleted": removed, "requested": len(ids)}


@app.get("/")
async def index() -> Any:
    return FileResponse(WEB_DIR / "index.html")


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
