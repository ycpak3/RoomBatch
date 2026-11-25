# 빌드 결과 확인과 로컬 서버 실행
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue

if (-not $nodeCommand) {
    Write-Error 'Node.js 22.12 or newer is required.'
    exit 1
}

if (-not (Test-Path (Join-Path $projectRoot 'dist\index.html'))) {
    Write-Error 'Build files are missing. Run npm ci and npm run build.'
    exit 1
}

# 기존 서버의 응답 확인
$ready = $false
try {
    $response = Invoke-WebRequest 'http://127.0.0.1:5197/' -UseBasicParsing -TimeoutSec 2
    $ready = $response.Content -match 'RoomBatch'
} catch {}

# 별도 창 표시 없는 정적 파일 서버 실행
if (-not $ready) {
    $logRoot = Join-Path $projectRoot 'logs'
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $serverPath = Join-Path $PSScriptRoot 'serve.mjs'
    $serverOptions = @{
        FilePath = $nodeCommand.Source
        ArgumentList = @(('"' + $serverPath + '"'))
        WorkingDirectory = $projectRoot
        WindowStyle = 'Hidden'
        RedirectStandardOutput = (Join-Path $logRoot 'server.log')
        RedirectStandardError = (Join-Path $logRoot 'server-error.log')
    }
    Start-Process @serverOptions

    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        Start-Sleep -Milliseconds 200
        try {
            $response = Invoke-WebRequest 'http://127.0.0.1:5197/' -UseBasicParsing -TimeoutSec 1
            if ($response.Content -match 'RoomBatch') {
                $ready = $true
                break
            }
        } catch {}
    }
}

if (-not $ready) {
    Write-Error 'Could not start RoomBatch. Check logs/server-error.log and port 5197.'
    exit 1
}

# 기본 브라우저의 편집 화면 열기
Start-Process 'http://127.0.0.1:5197/'
