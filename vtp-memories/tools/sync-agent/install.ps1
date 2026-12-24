# Cài VTP Sync Agent chạy nền mỗi khi đăng nhập Windows. Không cần quyền quản trị.
# Cách dùng: chuột phải vào file, chọn "Run with PowerShell".
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'VTP Sync\app'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Host 'Chưa có Node.js. Hãy cài bản LTS từ https://nodejs.org rồi chạy lại.' -ForegroundColor Yellow; Read-Host 'Nhấn Enter để đóng'; exit 1 }
New-Item -ItemType Directory -Force $dst | Out-Null
Copy-Item (Join-Path $src 'agent.mjs'), (Join-Path $src 'core.mjs'), (Join-Path $src 'package.json') $dst -Force
Push-Location $dst
try {
  npm install --omit=dev --no-audit --no-fund
  node agent.mjs login
  $folder = Read-Host 'Thư mục ảnh cần theo dõi (ví dụ D:\VTP_MEMORIES)'
  $keep = Read-Host 'Mỗi thư mục con là một album? (c/k)'
  if ($keep -eq 'c') { node agent.mjs add $folder --keep } else { node agent.mjs add $folder }
} finally { Pop-Location }
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$dst\agent.mjs' run`"" -WorkingDirectory $dst
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'VTP Sync Agent' -Action $action -Trigger $trigger -Settings $set -Force | Out-Null
Start-ScheduledTask -TaskName 'VTP Sync Agent'
Write-Host 'Đã cài xong. Ảnh mới trong thư mục sẽ tự lên kho gia đình.' -ForegroundColor Green
Read-Host 'Nhấn Enter để đóng'
