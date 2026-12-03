<#
.SYNOPSIS
  Idempotent Windows setup for agy-auto-video isolated runtime (~/.agy-auto-video).
  Does NOT modify your existing system Python (e.g. C:\Python38) or write inside the plugin directory.
#>

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeHome = if ($env:AGY_AUTO_VIDEO_HOME) { $env:AGY_AUTO_VIDEO_HOME } else { Join-Path $env:USERPROFILE ".agy-auto-video" }
$VenvDir = Join-Path $RuntimeHome ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$BgmDir = Join-Path $RuntimeHome "bgm"
$CacheDir = Join-Path $RuntimeHome "cache\media"
$ConfigPath = Join-Path $RuntimeHome "config.json"

Write-Host "[agy-auto-video] Runtime home: $RuntimeHome" -ForegroundColor Cyan

foreach ($d in @($RuntimeHome, $BgmDir, $CacheDir)) {
  if (-not (Test-Path $d)) {
    New-Item -ItemType Directory -Force -Path $d | Out-Null
  }
}

if (-not (Test-Path $ConfigPath)) {
  $defaultCfg = @'
{
  "pexels_api_key": "",
  "pixabay_api_key": "",
  "default_voice": "zh-CN-XiaoxiaoNeural",
  "default_ratio": "9:16",
  "default_subtitle_style": "modern-gold",
  "subtitle_font": "",
  "bgm_dir": "",
  "output_dir": "",
  "prefer_nvenc": true
}
'@
  [System.IO.File]::WriteAllText($ConfigPath, $defaultCfg, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "[agy-auto-video] Created default config: $ConfigPath" -ForegroundColor Green
} else {
  Write-Host "[agy-auto-video] Keeping existing config: $ConfigPath" -ForegroundColor Yellow
}

$uvCmd = Get-Command uv -ErrorAction SilentlyContinue
if ($uvCmd) {
  Write-Host "[agy-auto-video] Found uv ($($uvCmd.Source)). Setting up isolated Python 3.12 venv..." -ForegroundColor Cyan
  if (-not (Test-Path $VenvPython)) {
    & uv venv --python 3.12 $VenvDir
  }
  & uv pip install --python $VenvPython "edge-tts>=7.0.0" "httpx>=0.27.0"
} else {
  Write-Host "[agy-auto-video] uv not found; checking system Python >= 3.10..." -ForegroundColor Yellow
  $pyCmd = Get-Command python -ErrorAction SilentlyContinue
  $pyOk = $false
  if ($pyCmd) {
    & python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
    if ($LASTEXITCODE -eq 0) { $pyOk = $true }
  }
  if (-not $pyOk) {
    Write-Host "[agy-auto-video] ERROR: Python >= 3.10 or uv is required (your existing Python 3.8 will NOT be modified)." -ForegroundColor Red
    Write-Host "  Install uv (recommended, auto-manages isolated Python 3.12):" -ForegroundColor White
    Write-Host "    winget install astral-sh.uv" -ForegroundColor Cyan
    Write-Host "  Then restart your terminal and re-run this script." -ForegroundColor White
    exit 1
  }
  if (-not (Test-Path $VenvPython)) {
    & python -m venv $VenvDir
  }
  & $VenvPython -m pip install --upgrade pip
  & $VenvPython -m pip install "edge-tts>=7.0.0" "httpx>=0.27.0"
}

$ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpegCmd) {
  Write-Host "[agy-auto-video] WARNING: ffmpeg is not in PATH. Install it before rendering:" -ForegroundColor Yellow
  Write-Host "    winget install Gyan.FFmpeg" -ForegroundColor Cyan
}

Write-Host "`n[agy-auto-video] Running environment diagnostics..." -ForegroundColor Cyan
& $VenvPython (Join-Path $ScriptDir "doctor.py")
