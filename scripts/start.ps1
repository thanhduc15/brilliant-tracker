param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$env:PYTHONUTF8 = '1'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Run scripts\setup.ps1 first.' }
if ($Dev) {
    $frontendPath = Join-Path $projectRoot 'frontend'
    $devProcess = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm.cmd run dev' -WorkingDirectory $frontendPath -WindowStyle Hidden -PassThru
    try { & $pythonExe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload }
    finally { if (-not $devProcess.HasExited) { taskkill.exe /PID $devProcess.Id /T /F | Out-Null } }
} else {
    if (-not (Test-Path -LiteralPath 'frontend\dist\index.html')) { throw 'Frontend build missing. Run scripts\setup.ps1.' }
    Write-Host 'Brilliant Tracker: http://127.0.0.1:8000 (Ctrl+C to stop)' -ForegroundColor Cyan
    & $pythonExe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
}
exit $LASTEXITCODE
