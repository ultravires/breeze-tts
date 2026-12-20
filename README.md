# Breeze 语音工坊

本地运行的 Breeze TTS 2 语音生成工作台：写台词、用一句话描述声音，实时听到结果。

- 提示词驱动的音色设计：不用参考音频，直接描述年龄、性别、音色、语速、情绪
- 音色克隆 / 音色导演：上传参考音频 + 逐字文稿，再用提示词指挥语气
- 流式生成与边生成边播放，中文、英文、中英混排都可以
- 声音事件（`[笑]`、`[叹气]`、`(sigh)`）内联在台词里
- 音色库、提示词库、历史记录、WAV / MP3 导出、种子复现
- 音色库：试听参考音频，重命名、修改文稿和描述，批量删除
- 提示词库：把常用的声音描述存起来，按设计 / 克隆 / 导演筛选，一键插入，支持批量删除
- 历史记录：多选删除，或把选中的音频打包导出为 ZIP
- 全部在本机运行，音频不上传

模型权重遵循 **BreezeBlue 研究与非商业许可**，自托管生成的内容不可商用，详见[许可](#许可与合规)。

## 快速开始（Windows）

需要：Windows 10/11、Python 3.10+、支持 Vulkan 的显卡（NVIDIA / AMD / Intel 均可）。

```powershell
cd E:\Workspaces\Contributes\breeze-tts
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File scripts\run.ps1
```

打开 <http://127.0.0.1:7861>。首次启动时引擎会把模型加载到显存，需要几秒到几分钟（Vulkan 首次编译着色器较慢），之后每次生成首包通常在数百毫秒内。

`setup.ps1` 会：

1. 创建 `.venv` 并安装网页服务依赖（FastAPI / httpx，很小）
2. 下载 Breeze-TTS-2.cpp 的 Windows Vulkan 运行时到 `runtime/`
3. 下载 GGUF 模型到 `models/`（默认 `q8_0`，约 3.6 GB）
4. 生成 `.env`

常用参数：

```powershell
# 显存紧张时换小一点的量化
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Quant q4_k

# 网络慢时增加并发连接
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Connections 24

# 走本地代理
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Proxy http://127.0.0.1:7890
```

Linux / macOS 使用 `bash scripts/setup.sh`、`bash scripts/run.sh`。

## 怎么用

1. **台词**：输入要朗读的内容。中文、英文都行，最多 6000 字。
2. **声音**：
   - **设计**：不传参考音频，写一句描述，例如「三十岁左右的女性，声音温暖略带沙哑，语速偏慢，像在深夜电台说话」。
   - **克隆**：上传一段 10 秒左右的干净人声，并把这段话一字不差地写进「逐字文稿」。
   - **导演**：在克隆的基础上再加一句指令，例如「压低声音，像在耳边说话」。
3. **提示词强度**：设计音色建议 3–4；克隆建议 1–2。数值越高越贴近描述，过高会失真。
4. 点「生成语音」（或 `Ctrl + Enter`）。生成过程中会边生成边播放，右侧波形实时更新。
5. 生成完成后可以播放、下载 WAV/MP3，或从「历史」里找回。

提示词小技巧：

- 描述「谁在说、怎么说话」：年龄、性别、音色质感、语速、情绪、场景。
- 满意的描述可以点「存为提示词」放进提示词库；在「提示词库」里可以搜索、筛选、编辑和删除，点「插入」即可写回描述框。
- 保存过的音色可以在「音色库」里试听、改名、修改文稿和描述；勾选多条可以批量删除。
- 参考音频建议 8–15 秒、单人、无背景音乐、无明显混响；文稿必须逐字一致。
- 声音事件需要较高的提示词强度（2–4）才容易触发：中文用 `[笑] [叹气] [咳嗽] [清嗓子] [吸气] [低语] [哽咽]`，英文用 `(laugh) (sigh) (cough) (clears throat) (inhale) (whisper)`。

## 引擎

应用本身不绑定推理实现，统一通过同一个流式接口（`POST /v1/audio/speech`，16-bit PCM）对接三种引擎：

| 引擎 | 说明 | 适用 |
| --- | --- | --- |
| `cpp`（默认） | [Breeze-TTS-2.cpp](https://github.com/HoppouAI/Breeze-TTS-2.cpp)，ggml + Vulkan，Windows/Linux 预编译二进制 | 通用，NVIDIA/AMD/Intel 都行；显存占用低 |
| `pytorch` | 官方 [breeze-tts](https://github.com/breezeblue-ai/breeze-tts) PyTorch 实现 | 有 NVIDIA CUDA 环境、想要官方实现时 |
| `external` | 连接已经运行的服务，不改动进程 | 端口转发、远程机器、自己管理生命周期 |

切换引擎只需改 `.env`：

```ini
BREEZE_ENGINE=pytorch
BREEZE_PYTORCH_PYTHON=.venv-torch/Scripts/python.exe
BREEZE_PYTORCH_REPO=vendor/breeze-tts
BREEZE_PYTORCH_MODEL=models/breeze-tts-2
```

### 使用官方 PyTorch 实现

官方给出的是 Linux + CUDA 路径；Windows 也能跑（本项目在 RTX 5070 Ti、torch 2.10.0+cu128 上实测通过），但没有官方支持。

```powershell
git clone https://github.com/breezeblue-ai/breeze-tts.git vendor/breeze-tts

# 复用系统里已安装的 torch，单独建一个环境
python -m venv --system-site-packages .venv-torch
.\.venv-torch\Scripts\pip install "torch>=2.9" torchaudio --index-url https://download.pytorch.org/whl/cu128
.\.venv-torch\Scripts\pip install "qwen-tts==0.1.1" "transformers==4.57.3" fastapi uvicorn python-multipart
```

权重约 7.6 GB，用项目自带的多线程下载器（支持断点续传、hf-mirror）：

```powershell
$base = "https://hf-mirror.com/BreezeBlue/Breeze-TTS-2/resolve/main"
$files = @(
  "config.json", "generation_config.json", "model.safetensors.index.json",
  "special_tokens_map.json", "tokenizer.json", "tokenizer_config.json",
  "model-00001-of-00002.safetensors", "model-00002-of-00002.safetensors",
  "audio_tokenizer/config.json", "audio_tokenizer/configuration.json",
  "audio_tokenizer/preprocessor_config.json", "audio_tokenizer/model.safetensors"
)
foreach ($f in $files) {
  python scripts\download.py "$base/$f" "models\breeze-tts-2/$f" -j 16
}
```

也可以直接用 `huggingface-cli download BreezeBlue/Breeze-TTS-2 --local-dir models/breeze-tts-2`（先设置 `HF_ENDPOINT=https://hf-mirror.com`）。

然后修改 `.env`：

```ini
BREEZE_ENGINE=pytorch
BREEZE_UPSTREAM_PORT=7860
```

重启应用即可。显存占用：eager 约 7.7 GB，`--fast-all`（CUDA Graph 快路径）约 14.4 GB。16 GB 卡建议用默认的 eager，并在生成时关闭占用显存的游戏/浏览器。

实测（RTX 5070 Ti 16 GB，PUBG 同时占用约 7.5 GB 显存、GPU 占用 35%）：模型加载约 5 分钟，短句首包约 2 秒，1–3 秒音频约需 10–20 秒生成（约 0.12–0.15x 实时）。显存越满越慢；Windows 显存不足时会分页，速度再掉一个数量级。

> 说明：qwen-tts 会尝试加载 SoX（仅 25 Hz 编解码器需要，Breeze 用的是 12 Hz），缺少 SoX 只会在启动时打印一条警告，不影响生成。

### 连接外部服务

```ini
BREEZE_ENGINE=external
BREEZE_UPSTREAM_URL=http://127.0.0.1:8080
```

适合把推理服务放在另一台机器，或者用自己编译的 `breeze-server`（带 `/v1/unload` 等新接口）。

## 配置

所有配置都在 `.env`（参考 `.env.example`），修改后重启应用。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `BREEZE_ENGINE` | `cpp` | `cpp` / `pytorch` / `external` |
| `BREEZE_HOST` | `127.0.0.1` | 网页服务监听地址 |
| `BREEZE_PORT` | `7861` | 网页服务端口 |
| `BREEZE_UPSTREAM_PORT` | `8137` | 推理服务端口（由应用启动时使用） |
| `BREEZE_UPSTREAM_URL` | 空 | external 模式的完整地址 |
| `BREEZE_AUTO_START` | `true` | 启动应用时自动拉起推理服务 |
| `BREEZE_STARTUP_TIMEOUT` | `600` | 等待模型加载的秒数 |
| `BREEZE_CPP_BIN` | `runtime/breeze-server.exe` | cpp 运行时路径 |
| `BREEZE_CPP_MODEL` | `models/breeze-tts-2-q8_0.gguf` | GGUF 模型路径 |
| `BREEZE_CPP_ARGS` | `--chunk-max 25 --parallel 1` | 追加给 breeze-server 的参数 |
| `BREEZE_PYTORCH_PYTHON` | `.venv-torch/Scripts/python.exe` | PyTorch 环境 |
| `BREEZE_PYTORCH_REPO` | `vendor/breeze-tts` | 官方仓库路径 |
| `BREEZE_PYTORCH_MODEL` | `models/breeze-tts-2` | 官方权重目录 |
| `BREEZE_DATA_DIR` | `data` | 历史、音色库、日志 |
| `BREEZE_HISTORY_LIMIT` | `200` | 历史记录条数上限 |
| `BREEZE_MAX_UPLOAD_MB` | `40` | 参考音频大小上限 |

## HTTP 接口

除了网页，也可以直接调用：

```bash
# 流式 PCM（s16le / 24 kHz / 单声道），响应头带 X-Sample-Rate
curl -N -X POST http://127.0.0.1:7861/api/speech \
  -F "text=[笑] 你好，欢迎来到今晚的故事时间。" \
  -F "instruction=一位温柔自信的年轻女性，声音清晰，语气亲切。" \
  -F "cfg_scale=3" \
  -F "seed=42" \
  --output out.pcm

# 一次性返回 WAV
curl -X POST http://127.0.0.1:7861/api/speech/wav \
  -F "text=The harbour lights came on one by one." \
  -F "instruction=A calm, low male voice, documentary narration." \
  -o out.wav
```

克隆音色时附上 `ref_audio=@reference.wav` 和 `ref_text=逐字文稿`；也可以先在网页里把音色存进音色库，再用 `voice_id` 引用。

其他接口：

| 路径 | 用途 |
| --- | --- |
| `GET /api/status` | 引擎状态、模型信息、日志 |
| `POST /api/engine/start|stop|restart` | 管理推理进程 |
| `GET /api/history` | 历史记录 |
| `GET /api/history/{id}/wav|mp3` | 下载 |
| `DELETE /api/history/{id}` | 删除一条历史 |
| `POST /api/history/batch/delete` | 批量删除历史，body `{"ids": [...]}` |
| `POST /api/history/batch/wav` | 把选中的历史音频打包成 ZIP |
| `GET/POST/DELETE /api/voices` | 音色库 |
| `PATCH /api/voices/{id}` | 修改音色名称、文稿或描述 |
| `POST /api/voices/batch/delete` | 批量删除音色，body `{"ids": [...]}` |
| `GET/POST/PUT/DELETE /api/prompts` | 提示词库；`GET` 支持 `?mode=design|clone|direction&q=关键词` |
| `POST /api/prompts/batch/delete` | 批量删除提示词，body `{"ids": [...]}` |

## 常见问题

**生成很慢（低于 1x 实时）**

- 关闭游戏、浏览器硬件加速、视频会议等占用 GPU 的程序。显存快满时 Windows 会开始分页，速度会掉一个数量级。
- 16 GB 显存建议 `q6_k` 或 `q4_k`；12 GB 用 `q4_k`。
- GGUF/Vulkan 在不同显卡上的性能差异较大；如果手里有 NVIDIA 卡，优先试试 `pytorch` 引擎。PyTorch 的 `--fast-all` 快路径（`BREEZE_PYTORCH_ARGS=--fast-all`）需要约 14.4 GB 显存，16 GB 卡要在关闭游戏后才装得下。
- 首次启动 Vulkan 运行时需要编译着色器，可能要一两分钟；之后会快很多。

**提示「缺少模型」**

运行 `setup.ps1`，或者手动下载：

```powershell
python scripts\download.py https://hf-mirror.com/HoppouAI/Breeze-TTS-2.cpp/resolve/main/breeze-tts-2-q8_0.gguf models\breeze-tts-2-q8_0.gguf -j 16
```

**端口被占用**

改 `.env` 里的 `BREEZE_PORT` / `BREEZE_UPSTREAM_PORT`，重启应用。

**没有声音 / 自动播放被拦截**

浏览器要求用户手势才能播放音频。点一下播放按钮即可；生成过程仍然会继续并保存到历史。

**录音用不了**

录音依赖浏览器 `MediaRecorder` 和服务器的 ffmpeg。没有 ffmpeg 时会提示改用 WAV 上传。Windows 上执行 `winget install Gyan.FFmpeg` 即可。

**生成的内容能商用吗**

不能。见下一节。

## 许可与合规

- **模型权重**（`BreezeBlue/Breeze-TTS-2`，包括 GGUF 转换版）采用 [BreezeBlue Research and Non-Commercial License](https://huggingface.co/BreezeBlue/Breeze-TTS-2/blob/main/LICENSE)：只允许研究和非商业用途；微调、量化、蒸馏得到的衍生模型同样受限；**自托管生成的音频也不能商用**。商业使用需要联系 BreezeBlue（contact@breeze.blue）单独授权。
- **官方推理代码**和 **Breeze-TTS-2.cpp** 的源代码是 Apache-2.0，但代码许可不授予模型权重的商用权。
- 通过 breezeblue.ai 官方托管 API 生成的内容，按该平台的服务条款处理。
- 使用参考音频、克隆任何人的声音前，请确认你拥有相应权利并取得本人同意；禁止用于冒充、诈骗、骚扰等用途。
- 本项目的应用代码由你本地维护，不包含在上述许可内；分发时请保留 `NOTICE.md` 中的第三方声明。

## 目录结构

```
breeze-tts/
├── app/                  # FastAPI 服务
│   ├── main.py           # 路由、流式转发、历史
│   ├── engine.py         # 引擎生命周期与 HTTP 桥接
│   ├── config.py         # .env 配置
│   ├── audio.py          # WAV / ffmpeg 工具
│   └── store.py          # 历史、音色库与提示词库
├── web/                  # 无构建步骤的前端
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── scripts/
│   ├── setup.ps1 / setup.sh
│   ├── run.ps1 / run.sh
│   └── download.py       # 多线程断点续传下载器
├── runtime/              # breeze-server（安装时下载）
├── models/               # 模型权重（安装时下载）
├── data/                 # 历史、音色库、提示词库、日志（运行时生成）
└── vendor/               # 官方 PyTorch 实现（可选）
```

## 已知限制

- 网页端一次只提交一段文本；超长文本由引擎按句切分。
- 声音事件和提示词跟随能力取决于模型本身，不是所有描述都会生效。
- `cpp` 的 v0.1.7 构建没有 `/v1/unload`，所以设置里的「释放显存」不可用；需要时请自行编译新版。
- 应用默认只监听 `127.0.0.1`，没有鉴权。不要直接暴露到公网。
