# Builds DeathFogLauncher.exe with the C# compiler that ships with Windows.
# Usage: .\build.ps1 [-Out <folder>]   (default: %USERPROFILE%\Games\DeathFogLauncher)
param([string]$Out = (Join-Path $env:USERPROFILE 'Games\DeathFogLauncher'))
$ErrorActionPreference = 'Stop'

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Force $Out | Out-Null
$exe = Join-Path $Out 'DeathFogLauncher.exe'
& $csc /nologo /target:winexe /platform:x64 "/out:$exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll (Join-Path $PSScriptRoot 'DeathFogLauncher.cs')
if ($LASTEXITCODE) { throw "Build failed ($LASTEXITCODE)" }
"Built $exe"
