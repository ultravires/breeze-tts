#!/usr/bin/env python3
"""Parallel, resumable HTTP downloader.

Used by the setup script to fetch the model checkpoint and the optional
Breeze-TTS-2.cpp runtime. Only depends on the Python standard library.

Examples:
    python scripts/download.py https://hf-mirror.com/HoppouAI/Breeze-TTS-2.cpp/resolve/main/breeze-tts-2-q8_0.gguf models/breeze-tts-2-q8_0.gguf -j 16
    python scripts/download.py <github release url> runtime/breeze-cpp-win.zip -j 4
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)
CHUNK = 1024 * 256
PRINT_LOCK = threading.Lock()


def log(message: str) -> None:
    with PRINT_LOCK:
        print(message, flush=True)


def request(url: str, *, method: str = "GET", headers: dict[str, str] | None = None,
            timeout: float = 60.0):
    req = urllib.request.Request(url, method=method)
    req.add_header("User-Agent", USER_AGENT)
    req.add_header("Accept", "*/*")
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    return urllib.request.urlopen(req, timeout=timeout)


def probe(url: str) -> tuple[int, str, bool]:
    """Return (size, final_url, range_supported)."""
    try:
        with request(url, method="HEAD") as response:
            size = int(response.headers.get("Content-Length") or 0)
            final = response.geturl()
            ranges = (response.headers.get("Accept-Ranges") or "").lower() == "bytes"
            if size:
                return size, final, ranges
    except urllib.error.HTTPError as exc:
        if exc.code not in (403, 405, 501):
            raise
    # Some CDNs reject HEAD; try a one byte ranged GET instead.
    with request(url, headers={"Range": "bytes=0-0"}) as response:
        content_range = response.headers.get("Content-Range") or ""
        final = response.geturl()
        if content_range.startswith("bytes 0-0/"):
            return int(content_range.split("/")[-1]), final, True
        size = int(response.headers.get("Content-Length") or 0)
        return size, final, False


class Part:
    def __init__(self, index: int, start: int, end: int, path: Path):
        self.index = index
        self.start = start
        self.end = end  # inclusive
        self.path = path
        self.done = 0

    @property
    def total(self) -> int:
        return self.end - self.start + 1


def download_part(url: str, part: Part, retries: int = 6) -> None:
    have = part.path.stat().st_size if part.path.exists() else 0
    if have >= part.total:
        part.done = part.total
        return

    attempt = 0
    while have < part.total:
        if attempt > retries:
            raise RuntimeError(f"part {part.index} failed after {retries} retries")
        offset = part.start + have
        headers = {"Range": f"bytes={offset}-{part.end}"}
        try:
            with request(url, headers=headers, timeout=120) as response:
                if response.status not in (200, 206):
                    raise RuntimeError(f"unexpected status {response.status}")
                if response.status == 200:
                    raise RuntimeError("server ignored Range header")
                with open(part.path, "ab") as handle:
                    while True:
                        data = response.read(CHUNK)
                        if not data:
                            break
                        handle.write(data)
                        have += len(data)
                        part.done = have
                        if have >= part.total:
                            break
        except Exception as exc:  # noqa: BLE001 - retried below
            attempt += 1
            log(f"  part {part.index}: {exc} (retry {attempt}/{retries})")
            time.sleep(min(2 * attempt, 10))
        if have >= part.total:
            break
    if have != part.total:
        raise RuntimeError(f"part {part.index} is {have} bytes, expected {part.total}")


def single_stream(url: str, out: Path) -> None:
    tmp = out.with_suffix(out.suffix + ".tmp")
    with request(url, timeout=120) as response, open(tmp, "wb") as handle:
        total = int(response.headers.get("Content-Length") or 0)
        have = 0
        started = time.time()
        while True:
            data = response.read(CHUNK)
            if not data:
                break
            handle.write(data)
            have += len(data)
            if total and time.time() - started > 1:
                speed = have / max(time.time() - started, 1e-6) / 1e6
                print(f"\r  {have / 1e6:8.1f} / {total / 1e6:.1f} MB  {speed:5.2f} MB/s",
                      end="", flush=True)
    print()
    tmp.replace(out)


def parallel(url: str, out: Path, size: int, connections: int, parts_dir: Path) -> None:
    parts_dir.mkdir(parents=True, exist_ok=True)
    connections = max(1, min(connections, (size + 1024 * 1024 - 1) // (1024 * 1024)))
    step = (size + connections - 1) // connections
    parts: list[Part] = []
    for index in range(connections):
        start = index * step
        end = min(size - 1, start + step - 1)
        if start > end:
            break
        parts.append(Part(index, start, end, parts_dir / f"{out.name}.part{index}"))

    # Seed part 0 from a partial single-stream download if one is lying around.
    if out.exists() and out.stat().st_size and not parts[0].path.exists():
        existing = out.stat().st_size
        if existing <= parts[0].total:
            out.rename(parts[0].path)
            log(f"  resuming from existing {existing / 1e6:.1f} MB")
        else:
            out.unlink()

    total = size
    started = time.time()
    stop = threading.Event()

    def reporter() -> None:
        while not stop.is_set():
            time.sleep(1)
            done = sum(min(p.done, p.total) for p in parts)
            speed = done / max(time.time() - started, 1e-6) / 1e6
            pct = done / total * 100
            print(f"\r  {done / 1e6:8.1f} / {total / 1e6:.1f} MB "
                  f"({pct:5.1f}%)  {speed:5.2f} MB/s", end="", flush=True)

    reporter_thread = threading.Thread(target=reporter, daemon=True)
    reporter_thread.start()
    try:
        with ThreadPoolExecutor(max_workers=len(parts)) as pool:
            futures = [pool.submit(download_part, url, part) for part in parts]
            for future in as_completed(futures):
                future.result()
    finally:
        stop.set()
        reporter_thread.join(timeout=2)
        print()

    missing = [p for p in parts if not p.path.exists() or p.path.stat().st_size != p.total]
    if missing:
        raise RuntimeError(f"{len(missing)} part(s) incomplete")

    tmp = out.with_suffix(out.suffix + ".tmp")
    with open(tmp, "wb") as handle:
        for part in parts:
            with open(part.path, "rb") as source:
                shutil.copyfileobj(source, handle, CHUNK * 4)
    if tmp.stat().st_size != size:
        raise RuntimeError(f"assembled size {tmp.stat().st_size} != {size}")
    tmp.replace(out)
    for part in parts:
        part.path.unlink(missing_ok=True)
    try:
        parts_dir.rmdir()
    except OSError:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Parallel resumable downloader")
    parser.add_argument("url")
    parser.add_argument("out", type=Path)
    parser.add_argument("-j", "--connections", type=int, default=8)
    parser.add_argument("--retries", type=int, default=6)
    args = parser.parse_args()

    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists() and out.stat().st_size:
        pass  # may be resumable or complete; probe decides below

    log(f"probing {args.url}")
    size, final_url, ranges = probe(args.url)
    if not size:
        log("server did not report a size, falling back to a single stream")
        single_stream(final_url, out)
        return 0

    if out.exists() and out.stat().st_size == size:
        log(f"already complete: {out} ({size / 1e6:.1f} MB)")
        return 0

    log(f"size {size / 1e6:.1f} MB, range support: {ranges}, connections: {args.connections}")
    if ranges and args.connections > 1:
        parallel(final_url, out, size, args.connections, out.parent / f".{out.name}.parts")
    else:
        single_stream(final_url, out)

    final_size = out.stat().st_size
    if final_size != size:
        log(f"WARNING: expected {size} bytes, got {final_size}")
        return 1
    log(f"done: {out} ({final_size / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
