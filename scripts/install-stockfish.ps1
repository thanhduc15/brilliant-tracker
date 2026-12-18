$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$engineDir = Join-Path $projectRoot 'engines'
New-Item -ItemType Directory -Force -Path $engineDir | Out-Null
$headers = @{ 'User-Agent' = 'BrilliantTracker-Setup'; 'Accept' = 'application/vnd.github+json' }
$release = Invoke-RestMethod -Uri 'https://api.github.com/repos/official-stockfish/Stockfish/releases/latest' -Headers $headers
$asset = $release.assets | Where-Object { $_.name -eq 'stockfish-windows-x86-64-universal.zip' } | Select-Object -First 1
if (-not $asset) { $asset = $release.assets | Where-Object { $_.name -eq 'stockfish-windows-x86-64.zip' } | Select-Object -First 1 }
if (-not $asset) { throw 'No compatible x64 Windows binary found. Download Stockfish from https://stockfishchess.org/download/ and use setup.ps1 -StockfishPath <exe>.' }
$zipPath = Join-Path $engineDir $asset.name
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -Headers $headers
if ($asset.digest -and $asset.digest.StartsWith('sha256:')) {
    $expected = $asset.digest.Substring(7)
    $actual = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
    if ($actual -ne $expected) { throw 'Stockfish download checksum mismatch.' }
}
$destination = Join-Path $engineDir $release.tag_name
Expand-Archive -LiteralPath $zipPath -DestinationPath $destination -Force
# Keep the upstream GPL license, source archive and release metadata beside the binary.
Invoke-WebRequest -Uri $release.zipball_url -OutFile (Join-Path $engineDir 'stockfish-source.zip') -Headers $headers
$release | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $engineDir 'release.json') -Encoding utf8
$binary = Get-ChildItem -LiteralPath $destination -Recurse -Filter 'stockfish*.exe' | Select-Object -First 1
if (-not $binary) { throw 'Stockfish executable was not found in the archive.' }
Write-Host "Installed $($release.tag_name): $($binary.FullName)" -ForegroundColor Green
