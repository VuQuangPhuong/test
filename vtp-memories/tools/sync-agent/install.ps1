# Cài VTP Sync Agent: tự đưa ảnh mới trong thư mục lên web, chạy nền mỗi khi mở máy.
# Cách dùng: bấm đúp CAI-DAT.cmd. Không cần quyền quản trị.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'VTP Sync\app'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Host 'Chưa có Node.js. Hãy cài bản LTS từ https://nodejs.org rồi chạy lại.' -ForegroundColor Yellow; exit 1 }
Stop-ScheduledTask -TaskName 'VTP Sync Agent' -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $dst | Out-Null
foreach ($f in 'agent.mjs', 'core.mjs', 'package.json', 'server.json') { $p = Join-Path $src $f; if (Test-Path $p) { Copy-Item $p $dst -Force } }
Push-Location $dst
try {
  Write-Host 'Đang chuẩn bị, chờ khoảng một phút...'
  & npm.cmd install --omit=dev --no-audit --no-fund --loglevel=error
  if ($LASTEXITCODE -ne 0) { throw 'Không cài được thành phần cần thiết. Kiểm tra mạng rồi chạy lại.' }
  if (-not (Test-Path (Join-Path $env:LOCALAPPDATA 'VTP Sync\config.json'))) { & $node agent.mjs login; if ($LASTEXITCODE -ne 0) { throw 'Đăng nhập chưa thành công.' } }
  if (Test-Path 'D:\VTP_MEMORIES') { & $node agent.mjs add 'D:\VTP_MEMORIES' }
  while ($true) {
    $folder = (Read-Host 'Thêm thư mục ảnh khác (dán đường dẫn), hoặc nhấn Enter để bỏ qua').Trim().Trim('"')
    if (-not $folder) { break }
    & $node agent.mjs add $folder
  }
  & $node agent.mjs status
} finally { Pop-Location }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$dst\agent.mjs' run`"" -WorkingDirectory $dst
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'VTP Sync Agent' -Action $action -Trigger $trigger -Settings $set -Force | Out-Null
Start-ScheduledTask -TaskName 'VTP Sync Agent'
Write-Host 'Xong. Từ giờ chỉ cần chép ảnh vào thư mục, web sẽ tự cập nhật.' -ForegroundColor Green
