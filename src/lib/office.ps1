# Chuyen file Office sang PDF bang Microsoft Office da cai tren may (COM).
# Luu y: giu file nay thuan ASCII vi Windows PowerShell 5.1 doc theo bang ma he thong.
param(
  [Parameter(Mandatory = $true)][ValidateSet('word', 'excel', 'powerpoint')][string]$Kind,
  [Parameter(Mandatory = $true)][string]$In,
  [Parameter(Mandatory = $true)][string]$Out,
  [switch]$FitWide,
  [switch]$AutoFit
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$missing = [Type]::Missing
$procName = @{ word = 'WINWORD'; excel = 'EXCEL'; powerpoint = 'POWERPNT' }[$Kind]
$progId = @{ word = 'Word.Application'; excel = 'Excel.Application'; powerpoint = 'PowerPoint.Application' }[$Kind]
$before = @(Get-Process -Name $procName -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$app = $null
$doc = $null
$code = 0
try {
  $app = New-Object -ComObject $progId
  # Bao PID do script nay tao ra, de ung dung co the dong rieng tien trinh do khi bi treo.
  $new = @(Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id })
  if ($new.Count -eq 1) { [Console]::Out.WriteLine("PID:$($new[0].Id)"); [Console]::Out.Flush() }
  $app.AutomationSecurity = 3 # tat macro
  switch ($Kind) {
    'word' {
      $app.Visible = $false
      $app.DisplayAlerts = 0
      # Mat khau gia: file co mat khau se bao loi thay vi hien hop thoai cho nhap.
      $doc = $app.Documents.Open($In, $false, $true, $false, 'x-no-password')
      $doc.ExportAsFixedFormat($Out, 17)
    }
    'excel' {
      $app.Visible = $false
      $app.DisplayAlerts = $false
      $app.EnableEvents = $false
      $doc = $app.Workbooks.Open($In, 0, $true, $missing, 'x-no-password', $missing, $true)
      foreach ($ws in $doc.Worksheets) {
        try {
          if ($AutoFit) { [void]$ws.Columns.AutoFit() }
          if ($FitWide) {
            $ws.PageSetup.Zoom = $false
            $ws.PageSetup.FitToPagesWide = 1
            $ws.PageSetup.FitToPagesTall = $false
          }
        } catch { } # sheet bi khoa hoac may khong co may in: giu nguyen thiet lap
      }
      $doc.ExportAsFixedFormat(0, $Out)
    }
    'powerpoint' {
      $doc = $app.Presentations.Open($In, -1, 0, 0)
      $doc.SaveAs($Out, 32)
    }
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  $code = 1
} finally {
  if ($doc) {
    try {
      if ($Kind -eq 'word') { $doc.Close(0) }
      elseif ($Kind -eq 'excel') { $doc.Close($false) }
      else { $doc.Saved = -1; $doc.Close() }
    } catch { }
  }
  if ($app) {
    # PowerPoint dung chung mot tien trinh: khong dong neu nguoi dung dang mo san.
    try { if ($Kind -ne 'powerpoint' -or $before.Count -eq 0) { $app.Quit() } } catch { }
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($app)
  }
  $doc = $null; $app = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
exit $code
