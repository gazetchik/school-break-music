$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:PATH = (Join-Path $ProjectRoot "tools\node") + ";" + (Join-Path $ProjectRoot "tools\python\tools") + ";" + (Join-Path $ProjectRoot "tools\dotnet") + ";" + $env:PATH
$env:DOTNET_ROOT = Join-Path $ProjectRoot "tools\dotnet"
