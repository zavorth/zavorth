param(
  [int]$Port = 3010
)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$fixture = Join-Path $root 'scripts\next-canvas-fixture'
$data = Join-Path $root '.tmp-next-e2e-data'
$log = Join-Path $root '.tmp-next-fixture.log'
$err = Join-Path $root '.tmp-next-fixture.err'
New-Item -ItemType Directory -Force -Path $data | Out-Null
Remove-Item -LiteralPath $log,$err -Force -ErrorAction SilentlyContinue
$env:DATA_DIR = $data
$env:INITIAL_PASSWORD = 'phase6-e2e-password-2026'
$env:ZAVORTH_E2E = '1'
$process = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d','/s','/c',"npx next dev --webpack --port $Port" -WorkingDirectory $fixture -RedirectStandardOutput $log -RedirectStandardError $err -PassThru
try {
  $ready = $false
  for ($i = 0; $i -lt 90; $i++) {
    try { $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing; if ($response.StatusCode -ge 100) { $ready = $true; break } } catch {}
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw "Next fixture did not become ready. See $log and $err" }
  $env:ZAVORTH_NEXT_CANVAS_EXTERNAL = '1'
  $env:ZAVORTH_NEXT_CANVAS_PORT = [string]$Port
  node scripts/run-next-canvas-e2e.mjs
} finally {
  if ($process -and -not $process.HasExited) { taskkill /PID $process.Id /T /F | Out-Null }
}
