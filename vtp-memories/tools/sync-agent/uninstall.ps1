# Gỡ VTP Sync Agent khỏi phần chạy nền. Không đụng tới ảnh trong thư mục của bạn hay ảnh trên máy chủ.
Stop-ScheduledTask -TaskName 'VTP Sync Agent' -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'VTP Sync Agent' -Confirm:$false -ErrorAction SilentlyContinue
Write-Host "Đã gỡ VTP Sync Agent. Muốn xóa cả phiên đăng nhập đã lưu, hãy xóa thư mục: $(Join-Path $env:LOCALAPPDATA 'VTP Sync')"
Read-Host 'Nhấn Enter để đóng'
