#!/usr/bin/env bash
# Breeze 语音工坊 - Linux / macOS 安装脚本
# 用法：bash scripts/setup.sh [q8_0|q6_k|q4_k]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
QUANT="${1:-q8_0}"
CONNECTIONS="${CONNECTIONS:-16}"

step() { printf '\n== %s\n' "$1"; }

step "检查 Python"
PYTHON_BIN="$(command -v python3 || command -v python)"
"$PYTHON_BIN" --version

step "创建虚拟环境 .venv"
if [ ! -x .venv/bin/python ]; then
  "$PYTHON_BIN" -m venv .venv
fi
.venv/bin/python -m pip install --upgrade pip --quiet
.venv/bin/python -m pip install -r requirements.txt

if [ ! -f .env ]; then
  cp .env.example .env
  echo "已生成 .env"
fi

step "下载 Breeze-TTS-2.cpp 运行时（Linux / Vulkan）"
if [ ! -x runtime/breeze-server ]; then
  mkdir -p runtime .download
  URL="https://github.com/HoppouAI/Breeze-TTS-2.cpp/releases/download/v0.1.7/breeze-tts-2-v0.1.7-linux-x64-vulkan.tar.gz"
  .venv/bin/python scripts/download.py "$URL" .download/breeze-cpp.tar.gz -j 4
  tar -xzf .download/breeze-cpp.tar.gz -C .download
  SRC="$(find .download -type f -name breeze-server -printf '%h\n' | head -n 1)"
  if [ -z "$SRC" ]; then
    echo "压缩包里没有找到 breeze-server" >&2
    exit 1
  fi
  cp -r "$SRC"/. runtime/
  chmod +x runtime/breeze-server
fi

step "下载模型（$QUANT）"
MODEL="models/breeze-tts-2-$QUANT.gguf"
if [ ! -f "$MODEL" ] || [ "$(stat -c%s "$MODEL" 2>/dev/null || echo 0)" -lt 1000000000 ]; then
  .venv/bin/python scripts/download.py \
    "https://hf-mirror.com/HoppouAI/Breeze-TTS-2.cpp/resolve/main/breeze-tts-2-$QUANT.gguf" \
    "$MODEL" -j "$CONNECTIONS"
fi
sed -i.bak "s#^BREEZE_CPP_MODEL=.*#BREEZE_CPP_MODEL=$MODEL#" .env && rm -f .env.bak

step "完成"
echo "启动：.venv/bin/python -m app"
echo "打开：http://127.0.0.1:7861"
echo "模型权重遵循 BreezeBlue 研究与非商业许可，自托管输出不可商用。"
