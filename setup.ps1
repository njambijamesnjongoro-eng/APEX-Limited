$ErrorActionPreference = "Stop"

$nodeHome = Join-Path $env:ProgramFiles "nodejs"
$nodeExe = Join-Path $nodeHome "node.exe"
$npmCmd = Join-Path $nodeHome "npm.cmd"

if (-not (Test-Path -LiteralPath $nodeExe)) {
  throw "Node.js was not found at $nodeExe"
}

if (-not (Test-Path -LiteralPath $npmCmd)) {
  throw "npm was not found at $npmCmd"
}

$paths = @($nodeHome) + (($env:PATH -split ";") | Where-Object {
  $_ -and $_ -ne $nodeHome -and $_ -notlike "*WindowsApps*"
} | Select-Object -Unique)

$env:PATH = $paths -join ";"

& $npmCmd install
