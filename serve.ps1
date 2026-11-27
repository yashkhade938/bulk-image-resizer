param(
  [int]$Port = 8000
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "Serving Bulk Resize Studio at http://localhost:$Port"
python -m http.server $Port
