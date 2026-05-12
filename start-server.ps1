$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Node = Join-Path $Root "tools\node\node.exe"

if (!(Test-Path $Node)) {
  throw "Node.js не найден. Сначала запустите install-dev-tools.ps1"
}

Set-Location $Root
& $Node server.js
