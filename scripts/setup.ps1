param([string]$StockfishPath = '', [switch]$SkipEngine)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
function Assert-Exit([string]$Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit $LASTEXITCODE)." } }
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Install Python 3.11+ from python.org, then run setup again.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22.12+ LTS, then run setup again.' }
python -c "import sys; assert sys.version_info >= (3,11), 'Python 3.11+ required'"
Assert-Exit 'Python check'
node -e "const [a,b]=process.versions.node.split('.').map(Number); if(a<22||(a===22&&b<12))process.exit(1)"
Assert-Exit 'Node version check (22.12+ required)'
if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) { python -m venv .venv; Assert-Exit 'Create venv' }
& '.\.venv\Scripts\python.exe' -m pip install -r requirements.txt
Assert-Exit 'Install Python dependencies'
Push-Location -LiteralPath (Join-Path $projectRoot 'frontend')
try {
    if (Test-Path -LiteralPath 'package-lock.json') { npm.cmd ci } else { npm.cmd install }
    Assert-Exit 'Install frontend dependencies'
    npm.cmd run build
    Assert-Exit 'Build frontend'
} finally { Pop-Location }
New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot 'engines') | Out-Null
if ($StockfishPath) {
    $engineSource = (Resolve-Path -LiteralPath $StockfishPath).Path
    Copy-Item -LiteralPath $engineSource -Destination (Join-Path $projectRoot 'engines\stockfish.exe')
} elseif (-not $SkipEngine -and -not (Get-ChildItem -LiteralPath (Join-Path $projectRoot 'engines') -Recurse -Filter 'stockfish*.exe')) {
    & (Join-Path $PSScriptRoot 'install-stockfish.ps1')
}
Write-Host 'Setup complete. Run scripts\start.ps1, then open http://127.0.0.1:8000.' -ForegroundColor Green
