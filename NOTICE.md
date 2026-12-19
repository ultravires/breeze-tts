# Third-party notices

This application orchestrates several third-party components. Their licenses
apply to those components; the model weights are **not** covered by Apache-2.0.

## Breeze TTS 2 model weights

- Source: <https://huggingface.co/BreezeBlue/Breeze-TTS-2>
- License: BreezeBlue Research and Non-Commercial License v1.1
  (<https://huggingface.co/BreezeBlue/Breeze-TTS-2/blob/main/LICENSE>)
- The license permits research and non-commercial use only. It explicitly
  states that it "is not an open source license" and grants no commercial
  rights. Model weights, derivative models (fine-tunes, LoRAs, merges,
  quantizations, distillations) and self-hosted outputs are restricted.
- Commercial use, including hosting or making the model's functionality
  available through an API or product, requires a separate written commercial
  license from RESONIA, INC. (BreezeBlue), contact@breeze.blue.
- The audio tokenizer is based on Qwen3-TTS, licensed Apache-2.0.

## Breeze-TTS-2.cpp

- Source: <https://github.com/HoppouAI/Breeze-TTS-2.cpp>
- Runtime binary: v0.1.7 Windows/Linux Vulkan builds
- Source code license: Apache-2.0
- The GGUF conversions of the weights remain under the BreezeBlue Research and
  Non-Commercial License. Quantizing or converting the weights does not change
  their license.
- The runtime directory contains copies of the project's `LICENSE` and
  `THIRD_PARTY_NOTICES.txt`.

## Official Breeze TTS 2 PyTorch implementation (optional)

- Source: <https://github.com/breezeblue-ai/breeze-tts>
- Source code license: Apache-2.0
- Model weights: BreezeBlue Research and Non-Commercial License (as above).

## Qwen3-TTS audio tokenizer (optional PyTorch engine)

- Package: `qwen-tts==0.1.1`
- License: Apache-2.0
- SoX bindings are present in the package for the 25 Hz codec; Breeze TTS 2 uses
  the 12 Hz tokenizer, so SoX itself is not required for generation.

## Web application dependencies

- FastAPI — MIT
- Starlette — BSD-3-Clause
- Uvicorn — BSD-3-Clause
- HTTPX — BSD-3-Clause
- python-multipart — Apache-2.0

## Fonts

The interface uses fonts installed on the operating system (Segoe UI,
Bahnschrift, Microsoft YaHei, PingFang SC, Cascadia Code). No web fonts are
downloaded.

## Acceptable use

Voice cloning and voice conversion may be regulated. Only use reference audio
you have the rights to use, and obtain explicit consent before cloning a
person's voice. Impersonation, fraud, harassment, deceptive political content
and synthetic audio that would materially mislead listeners are prohibited by
the model license and by this project's intended use.
