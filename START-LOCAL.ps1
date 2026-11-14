$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
if (-not (Test-Path (Join-Path $backend '.venv'))) { py -m venv (Join-Path $backend '.venv') }
& (Join-Path $backend '.venv\Scripts\python.exe') -m pip install -r (Join-Path $backend 'requirements.txt')
$env:DATABASE_URL = 'sqlite:///' + ((Join-Path $backend 'grocr.db') -replace '\\','/')
if (-not $env:JWT_SECRET) { $env:JWT_SECRET = 'local-development-secret-change-this-before-deployment-32chars' }
$env:CORS_ORIGINS = 'http://127.0.0.1:8080,http://localhost:8080'
Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location '$backend'; `$env:DATABASE_URL='$env:DATABASE_URL'; `$env:JWT_SECRET='$env:JWT_SECRET'; `$env:CORS_ORIGINS='$env:CORS_ORIGINS'; & '.venv\Scripts\python.exe' -m alembic upgrade head; & '.venv\Scripts\python.exe' -m uvicorn app.main:app --reload"
Start-Process powershell -ArgumentList '-NoExit','-Command',"Set-Location '$frontend'; py -m http.server 8080"
Start-Sleep -Seconds 2
Start-Process 'http://127.0.0.1:8080'
