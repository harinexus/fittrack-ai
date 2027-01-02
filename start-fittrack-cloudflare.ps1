$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $repoRoot "backend"
$uvicorn = Join-Path $backendDir ".venv\Scripts\uvicorn.exe"
$tokenFile = Join-Path $env:USERPROFILE ".cloudflared\fittrack-ai-backend.token"

if (-not (Test-Path $uvicorn)) {
    Write-Error "Backend virtual environment not found at $uvicorn"
}

if (-not (Test-Path $tokenFile)) {
    Write-Error "Cloudflare Tunnel token file not found at $tokenFile"
}

$cloudflared = Get-Command cloudflared -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $cloudflared) {
    $cachedCloudflared = Join-Path $env:APPDATA "xdg.config\.wrangler\cloudflared\2026.12.2\cloudflared.exe"
    if (Test-Path $cachedCloudflared) {
        $cloudflared = $cachedCloudflared
    } else {
        Write-Error "cloudflared.exe not found in PATH or $cachedCloudflared"
    }
}

$portListening = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if (-not $portListening) {
    Write-Host "Starting FitTrack AI FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
    Start-Process -FilePath $uvicorn `
        -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
        -WorkingDirectory $backendDir `
        -WindowStyle Normal
    Start-Sleep -Seconds 2
} else {
    Write-Host "FitTrack AI FastAPI backend already listening on port 8000." -ForegroundColor Green
}

Write-Host "Starting Cloudflare Named Tunnel (fittrack-ai-backend) -> https://fittrack-ai.harinx2005.workers.dev ..." -ForegroundColor Cyan
$env:TUNNEL_TOKEN = (Get-Content -Raw $tokenFile).Trim()
& $cloudflared tunnel --no-autoupdate --protocol quic run
