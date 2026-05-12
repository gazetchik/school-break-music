$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ToolsDir = Join-Path $Root "tools"
$DownloadDir = Join-Path $ToolsDir "_downloads"
$NodeDir = Join-Path $ToolsDir "node"
$PythonDir = Join-Path $ToolsDir "python"
$DotnetDir = Join-Path $ToolsDir "dotnet"

New-Item -ItemType Directory -Force -Path $ToolsDir, $DownloadDir | Out-Null

function Download-File {
  param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][string]$OutFile
  )

  Write-Host "Downloading $Url"
  Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing
}

function Add-PathLine {
  param([Parameter(Mandatory = $true)][string]$Line)
  $EnvFile = Join-Path $Root "dev-env.ps1"
  if (!(Test-Path $EnvFile) -or -not (Select-String -Path $EnvFile -Pattern ([regex]::Escape($Line)) -Quiet)) {
    Add-Content -Path $EnvFile -Value $Line -Encoding UTF8
  }
}

Write-Host "Installing Node.js..."
$NodeIndex = Invoke-RestMethod "https://nodejs.org/dist/index.json"
$NodeVersion = ($NodeIndex | Where-Object { $_.lts -ne $false } | Select-Object -First 1).version
$NodeZip = "node-$NodeVersion-win-x64.zip"
$NodeUrl = "https://nodejs.org/dist/$NodeVersion/$NodeZip"
$NodeZipPath = Join-Path $DownloadDir $NodeZip
if (!(Test-Path $NodeZipPath)) {
  Download-File -Url $NodeUrl -OutFile $NodeZipPath
}
if (Test-Path $NodeDir) {
  Remove-Item -LiteralPath $NodeDir -Recurse -Force
}
Expand-Archive -Path $NodeZipPath -DestinationPath $ToolsDir -Force
$ExpandedNodeDir = Join-Path $ToolsDir "node-$NodeVersion-win-x64"
Move-Item -LiteralPath $ExpandedNodeDir -Destination $NodeDir

Write-Host "Installing Python..."
$PythonNugetUrl = "https://www.nuget.org/api/v2/package/python/3.12.10"
$PythonPackage = Join-Path $DownloadDir "python.3.12.10.nupkg"
$PythonZip = Join-Path $DownloadDir "python.3.12.10.zip"
if (!(Test-Path $PythonPackage)) {
  Download-File -Url $PythonNugetUrl -OutFile $PythonPackage
}
Copy-Item -LiteralPath $PythonPackage -Destination $PythonZip -Force
if (Test-Path $PythonDir) {
  Remove-Item -LiteralPath $PythonDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $PythonDir | Out-Null
Expand-Archive -Path $PythonZip -DestinationPath $PythonDir -Force

Write-Host "Installing .NET SDK..."
$DotnetInstall = Join-Path $DownloadDir "dotnet-install.ps1"
if (!(Test-Path $DotnetInstall)) {
  Download-File -Url "https://dot.net/v1/dotnet-install.ps1" -OutFile $DotnetInstall
}
& powershell -NoProfile -ExecutionPolicy Bypass -File $DotnetInstall -Channel STS -InstallDir $DotnetDir

$NodePath = $NodeDir
$PythonPath = Join-Path $PythonDir "tools"
$DotnetPath = $DotnetDir

Set-Content -Path (Join-Path $Root "dev-env.ps1") -Value @(
  '$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path'
  '$env:PATH = (Join-Path $ProjectRoot "tools\node") + ";" + (Join-Path $ProjectRoot "tools\python\tools") + ";" + (Join-Path $ProjectRoot "tools\dotnet") + ";" + $env:PATH'
  '$env:DOTNET_ROOT = Join-Path $ProjectRoot "tools\dotnet"'
) -Encoding UTF8

Write-Host ""
Write-Host "Installed tools:"
& (Join-Path $NodePath "node.exe") --version
& (Join-Path $NodePath "npm.cmd") --version
& (Join-Path $PythonPath "python.exe") --version
& (Join-Path $DotnetPath "dotnet.exe") --version
Write-Host ""
Write-Host "To use them in a new PowerShell session, run:"
Write-Host ". .\dev-env.ps1"
