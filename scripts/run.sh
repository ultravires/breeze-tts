#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
if [ ! -x .venv/bin/python ]; then
  echo "还没有安装。先运行：bash scripts/setup.sh"
  exit 1
fi
echo "Breeze 语音工坊 -> http://127.0.0.1:7861"
exec .venv/bin/python -m app
