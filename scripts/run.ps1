#Requires -Version 5.1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    Write-Host "还没有安装。先运行：" -ForegroundColor Yellow
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1"
    exit 1
}

Write-Host "Breeze 语音工坊 -> http://127.0.0.1:7861" -ForegroundColor Green
& $python -m app
