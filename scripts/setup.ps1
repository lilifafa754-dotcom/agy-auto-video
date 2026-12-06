<#
.SYNOPSIS
  Idempotent Windows setup for agy-auto-video v2.3 isolated runtime (~/.agy-auto-video).
  - Creates isolated Python 3.12 venv with numpy, edge-tts, httpx (never touches C:\Python38).
  - Ensures HyperFrames (hyperframes@0.9.79) headless Chromium via npx.cmd (avoids npx.ps1 policy blocks).
  - Caches three.min.js (three@0.149.0) under ~/.agy-auto-video/vendor/.
  - Optional: pass -WithLocalVoice to also install kokoro-onnx, soundfile, and Parakeet model.
  - Optional: pass -WithCjkFonts to cache SIL OFL Noto Serif SC + LXGW WenKai under ~/.agy-auto-video/fonts/.
  - Optional: pass -WithHanziData to cache Make Me a Hanzi stroke/radical/Pinyin data under ~/.agy-auto-video/data/.
#>
param(
  [switch]$WithLocalVoice,
  [switch]$WithCjkFonts,
  [switch]$WithHanziData
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeHome = if ($env:AGY_AUTO_VIDEO_HOME) { $env:AGY_AUTO_VIDEO_HOME } else { Join-Path $env:USERPROFILE ".agy-auto-video" }
$VenvDir = Join-Path $RuntimeHome ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$VendorDir = Join-Path $RuntimeHome "vendor"
$ThreePath = Join-Path $VendorDir "three.min.js"
$FontsDir = Join-Path $RuntimeHome "fonts"
$DataDir = Join-Path $RuntimeHome "data"
$BgmDir = Join-Path $RuntimeHome "bgm"
$CacheDir = Join-Path $RuntimeHome "cache\media"
$ConfigPath = Join-Path $RuntimeHome "config.json"

# Refresh PATH so winget-installed uv, ffmpeg, and node/npx.cmd are always visible
$machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
$wingetLinks = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links"
$ffmpegBins = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages") -Filter "Gyan.FFmpeg*" -Directory -ErrorAction SilentlyContinue |
  ForEach-Object { Get-ChildItem -Path $_.FullName -Filter "ffmpeg.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty DirectoryName }
$env:Path = (@($wingetLinks) + @($ffmpegBins) + @($userPath, $machinePath, $env:Path) | Where-Object { $_ }) -join ";"

Write-Host "[agy-auto-video v2.3] Runtime home: $RuntimeHome" -ForegroundColor Cyan

foreach ($d in @($RuntimeHome, $VendorDir, $FontsDir, $DataDir, $BgmDir, $CacheDir)) {
  if (-not (Test-Path $d)) {
    New-Item -ItemType Directory -Force -Path $d | Out-Null
  }
}

if (-not (Test-Path $ConfigPath)) {
  $defaultCfg = @'
{
  "pexels_api_key": "",
  "pixabay_api_key": "",
  "gemini_api_key": "",
  "default_voice": "edge:zh-CN-XiaoxiaoNeural",
  "default_aspect": "16:9",
  "default_style": "cinema-dark"
}
'@
  [System.IO.File]::WriteAllText($ConfigPath, $defaultCfg, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "[agy-auto-video] Created default config: $ConfigPath" -ForegroundColor Green
}

# 1. Isolated Python 3.12 venv + numpy, edge-tts, httpx
$uvCmd = Get-Command uv -ErrorAction SilentlyContinue
if ($uvCmd) {
  Write-Host "[agy-auto-video] Setting up isolated Python 3.12 venv via uv..." -ForegroundColor Cyan
  if (-not (Test-Path $VenvPython)) {
    & $uvCmd.Source venv --python 3.12 $VenvDir
  }
  & $uvCmd.Source pip install --python $VenvPython "numpy>=1.26.0" "edge-tts>=7.0.0" "httpx>=0.27.0"
  if ($WithLocalVoice) {
    Write-Host "[agy-auto-video] Installing optional kokoro-onnx + soundfile..." -ForegroundColor Cyan
    & $uvCmd.Source pip install --python $VenvPython "kokoro-onnx" "soundfile"
  }
} else {
  $pyCmd = Get-Command python -ErrorAction SilentlyContinue
  $pyOk = $false
  if ($pyCmd) {
    & python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
    if ($LASTEXITCODE -eq 0) { $pyOk = $true }
  }
  if (-not $pyOk) {
    Write-Host "[agy-auto-video] ERROR: uv or Python >= 3.10 is required." -ForegroundColor Red
    Write-Host "  Install via: winget install astral-sh.uv" -ForegroundColor Cyan
    exit 1
  }
  if (-not (Test-Path $VenvPython)) {
    & python -m venv $VenvDir
  }
  & $VenvPython -m pip install --upgrade pip
  & $VenvPython -m pip install "numpy>=1.26.0" "edge-tts>=7.0.0" "httpx>=0.27.0"
  if ($WithLocalVoice) {
    & $VenvPython -m pip install "kokoro-onnx" "soundfile"
  }
}

# 2. Node 22+ & HyperFrames headless Chromium (always call npx.cmd to avoid npx.ps1 ExecutionPolicy errors)
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "[agy-auto-video] ERROR: Node.js 22+ not found. Install via: winget install OpenJS.NodeJS.LTS" -ForegroundColor Red
  exit 1
}
$npxCmd = Get-Command npx.cmd -ErrorAction SilentlyContinue
if (-not $npxCmd) {
  $nodeDir = Split-Path -Parent $nodeCmd.Source
  $candNpx = Join-Path $nodeDir "npx.cmd"
  if (Test-Path $candNpx) { $npxCmd = Get-Item $candNpx }
}
if (-not $npxCmd) {
  Write-Host "[agy-auto-video] ERROR: npx.cmd not found beside node.exe." -ForegroundColor Red
  exit 1
}
$npxExe = if ($npxCmd.Source) { $npxCmd.Source } else { $npxCmd.FullName }

Write-Host "[agy-auto-video] Ensuring HyperFrames (hyperframes@0.9.79) headless Chrome..." -ForegroundColor Cyan
$env:NO_UPDATE_NOTIFIER = "1"
$env:npm_config_update_notifier = "false"
& $npxExe -y "hyperframes@0.9.79" browser ensure
if ($LASTEXITCODE -ne 0) {
  Write-Host "[agy-auto-video] ERROR: hyperframes browser ensure failed." -ForegroundColor Red
  exit 1
}

if ($WithLocalVoice) {
  Write-Host "[agy-auto-video] Installing optional Parakeet alignment model..." -ForegroundColor Cyan
  & $npxExe -y "hyperframes@0.9.79" models install parakeet
}

# 3. Cache three.min.js offline for Mode: 3d / hybrid (via httpx honoring system proxy)
if (-not (Test-Path $ThreePath)) {
  Write-Host "[agy-auto-video] Caching three@0.149.0 (three.min.js) for offline 3D scenes..." -ForegroundColor Cyan
  & $VenvPython -B -c "import httpx, pathlib; r = httpx.get('https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js', follow_redirects=True, timeout=30.0); r.raise_for_status(); pathlib.Path(r'$ThreePath').write_bytes(r.content); print('Cached three.min.js:', len(r.content), 'bytes')"
}

# 3b. Optional SIL OFL CJK art font pack (Noto Serif SC variable + LXGW WenKai) stored strictly outside plugin repo
if ($WithCjkFonts) {
  $SerifPath = Join-Path $FontsDir "NotoSerifSC-Regular.ttf"
  $KaiPath = Join-Path $FontsDir "LXGWWenKai-Regular.ttf"
  if (-not (Test-Path $SerifPath)) {
    Write-Host "[agy-auto-video] Caching SIL OFL Noto Serif SC (variable Songti)..." -ForegroundColor Cyan
    & $VenvPython -B -c "import httpx, pathlib; r = httpx.get('https://github.com/google/fonts/raw/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf', follow_redirects=True, timeout=120.0); r.raise_for_status(); pathlib.Path(r'$SerifPath').write_bytes(r.content); print('Cached NotoSerifSC-Regular.ttf:', len(r.content), 'bytes')"
  }
  if (-not (Test-Path $KaiPath)) {
    Write-Host "[agy-auto-video] Caching SIL OFL LXGW WenKai (Kaiti)..." -ForegroundColor Cyan
    & $VenvPython -B -c "import httpx, pathlib; r = httpx.get('https://github.com/lxgw/LxgwWenKai/releases/download/v1.520/LXGWWenKai-Regular.ttf', follow_redirects=True, timeout=120.0); r.raise_for_status(); pathlib.Path(r'$KaiPath').write_bytes(r.content); print('Cached LXGWWenKai-Regular.ttf:', len(r.content), 'bytes')"
  }
}

# 3c. Optional Make Me a Hanzi vector stroke, radical & Pinyin dataset (~12.8 MB, external cache)
if ($WithHanziData) {
  Write-Host "[agy-auto-video] Caching Make Me a Hanzi stroke/radical/Pinyin dataset..." -ForegroundColor Cyan
  & $VenvPython -B (Join-Path $ScriptDir "glyph_paths.py") --ensure
}

# 4. FFmpeg check
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  Write-Host "[agy-auto-video] WARNING: ffmpeg not in PATH. Install via: winget install Gyan.FFmpeg" -ForegroundColor Yellow
}

Write-Host "`n[agy-auto-video] Running v2.3 diagnostics..." -ForegroundColor Cyan
& $VenvPython -B (Join-Path $ScriptDir "doctor.py")
