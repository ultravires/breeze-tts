#Requires -Version 5.1
<#
  Breeze 语音工坊 - Windows 一键安装

  用法：
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Quant q4_k -Connections 16
    powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Proxy http://127.0.0.1:7890
#>
param(
    [int]$Connections = 16,
    [ValidateSet("q8_0", "q6_k", "q4_k")] [string]$Quant = "q8_0",
    [switch]$SkipDownload,
    [switch]$SkipRuntime,
    [string]$Proxy = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Write-Step($message) {
    Write-Host ""
    Write-Host "== $message" -ForegroundColor Cyan
}

function Get-Python {
    foreach ($candidate in @("python", "py")) {
        $command = Get-Command $candidate -ErrorAction SilentlyContinue
        if ($command) { return $command.Source }
    }
    throw "没有找到 Python。请先安装 Python 3.10+ 并加入 PATH。"
}

if ($Proxy) {
    $env:HTTPS_PROXY = $Proxy
    $env:HTTP_PROXY = $Proxy
    Write-Host "使用代理 $Proxy 下载" -ForegroundColor Yellow
}

Write-Step "检查 Python"
$python = Get-Python
& $python --version
if ($LASTEXITCODE -ne 0) { throw "Python 无法运行" }

Write-Step "创建虚拟环境 .venv"
if (-not (Test-Path ".venv\Scripts\python.exe")) {
    & $python -m venv .venv
}
$venvPython = Join-Path $root ".venv\Scripts\python.exe"
& $venvPython -m pip install --upgrade pip --quiet
& $venvPython -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "依赖安装失败" }

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "已生成 .env（可按需修改端口和引擎）"
}

if (-not $SkipRuntime -and -not $SkipDownload) {
    Write-Step "下载 Breeze-TTS-2.cpp 运行时（Windows / Vulkan）"
    $runtimeDir = Join-Path $root "runtime"
    $serverExe = Join-Path $runtimeDir "breeze-server.exe"
    if (Test-Path $serverExe) {
        Write-Host "已存在，跳过"
    } else {
        New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
        $zip = Join-Path $root ".download\breeze-cpp-win.zip"
        $zipUrl = "https://github.com/HoppouAI/Breeze-TTS-2.cpp/releases/download/v0.1.7/breeze-tts-2-v0.1.7-windows-x64-vulkan.zip"
        & $venvPython scripts\download.py $zipUrl $zip -j 4
        if ($LASTEXITCODE -ne 0) { throw "运行时下载失败。可以手动下载后解压到 runtime\ 目录。" }

        $temp = Join-Path $root ".download\breeze-cpp-extract"
        if (Test-Path $temp) { Remove-Item -Recurse -Force $temp }
        Expand-Archive -Path $zip -DestinationPath $temp -Force
        $found = Get-ChildItem -Path $temp -Filter "breeze-server.exe" -Recurse | Select-Object -First 1
        if (-not $found) { throw "压缩包里没有找到 breeze-server.exe" }
        Copy-Item -Path (Join-Path $found.DirectoryName "*") -Destination $runtimeDir -Recurse -Force
        Remove-Item -Recurse -Force $temp
    }
}

if (-not $SkipDownload) {
    Write-Step "下载模型（$Quant）"
    $modelName = "breeze-tts-2-$Quant.gguf"
    $modelPath = Join-Path $root "models\$modelName"
    if ((Test-Path $modelPath) -and ((Get-Item $modelPath).Length -gt 1GB)) {
        Write-Host "已存在，跳过"
    } else {
        $modelUrl = "https://hf-mirror.com/HoppouAI/Breeze-TTS-2.cpp/resolve/main/$modelName"
        & $venvPython scripts\download.py $modelUrl $modelPath -j $Connections
        if ($LASTEXITCODE -ne 0) { throw "模型下载失败，请检查网络后重试。" }
    }
    # 让 .env 指向实际下载的量化文件
    $envFile = Join-Path $root ".env"
    $content = Get-Content $envFile -Raw -Encoding UTF8
    $content = $content -replace "BREEZE_CPP_MODEL=.*", "BREEZE_CPP_MODEL=models/$modelName"
    [System.IO.File]::WriteAllText($envFile, $content, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Step "完成"
Write-Host "启动应用：" -ForegroundColor Green
Write-Host "  .\.venv\Scripts\python.exe -m app"
Write-Host "然后打开 http://127.0.0.1:7861"
Write-Host ""
Write-Host "首次启动时引擎会加载模型（cpp 约几秒；PyTorch 引擎可能几分钟）。" -ForegroundColor DarkGray
Write-Host "模型权重遵循 BreezeBlue 研究与非商业许可，自托管输出不可商用。" -ForegroundColor DarkGray
