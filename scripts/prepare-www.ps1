$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Www = Join-Path $Root "www"

if (Test-Path $Www) {
  Remove-Item $Www -Recurse -Force
}
New-Item -ItemType Directory -Path $Www | Out-Null

$Items = @("index.html", "styles.css", "manifest.webmanifest", "sw.js", "js", "assets")
foreach ($Item in $Items) {
  $Src = Join-Path $Root $Item
  if (Test-Path $Src) {
    Copy-Item $Src -Destination $Www -Recurse -Force
  }
}

Write-Host "Prepared Capacitor web bundle in $Www"
