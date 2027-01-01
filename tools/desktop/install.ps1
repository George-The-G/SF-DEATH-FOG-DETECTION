# Puts the program in %USERPROFILE%\Games\<name of the game>, or brings the one there up to date. Needs Node.js.
# Usage: .\install.ps1 [-Out <folder>] [-Electron <version>]
# The game itself is the website and always current. Run this again now and then for a newer Electron (the browser inside), with the program closed. What was saved is in another folder and stays.
param([string]$Out, [string]$Electron = 'latest')
$ErrorActionPreference = 'Stop'
$name = (Get-Content (Join-Path $PSScriptRoot 'app\game.json') -Raw | ConvertFrom-Json).name
if (-not $Out) { $Out = Join-Path $env:USERPROFILE "Games\$name" }
$exe = Join-Path $Out "$name.exe"
if (Get-Process | Where-Object { $_.Path -eq $exe }) { throw "$name is running. Quit it first." }

# its own folder for each run, so that nothing old is picked up
$work = Join-Path $env:TEMP ("desktop-app-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
try {
    Push-Location $work
    try {
        Set-Content package.json '{ "private": true }' -Encoding ascii
        & npm.cmd install "electron@$Electron" --no-audit --no-fund --loglevel=error
        if ($LASTEXITCODE) { throw "npm could not fetch Electron ($LASTEXITCODE)" }
        & node node_modules/electron/install.js
        if ($LASTEXITCODE) { throw "Electron could not be downloaded ($LASTEXITCODE)" }
    } finally { Pop-Location }
    $dist = Join-Path $work 'node_modules\electron\dist'
    if (-not (Test-Path (Join-Path $dist 'electron.exe'))) { throw 'Electron came without its program.' }
    New-Item -ItemType Directory -Force $Out | Out-Null
    Copy-Item (Join-Path $dist '*') $Out -Recurse -Force
    Move-Item (Join-Path $Out 'electron.exe') $exe -Force
    New-Item -ItemType Directory -Force (Join-Path $Out 'resources\app') | Out-Null
    Copy-Item (Join-Path $PSScriptRoot 'app\*') (Join-Path $Out 'resources\app') -Recurse -Force
    "$name is in $Out (Electron $((Get-Content (Join-Path $dist 'version') -Raw).Trim()))"
} finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
