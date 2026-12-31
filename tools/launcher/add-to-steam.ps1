# Adds the launcher to Steam as a non-Steam game, keeping the entries already there.
# Steam must be closed: it rewrites shortcuts.vdf from memory when it exits.
# Usage: .\add-to-steam.ps1 [-Exe <path>] [-Name <title>]
param(
    [string]$Exe = (Join-Path $env:USERPROFILE 'Games\DeathFogLauncher\DeathFogLauncher.exe'),
    [string]$Name = 'Death Fog',
    [string]$ConfigDir   # for trying the script on a copy of Steam's config folder
)
$ErrorActionPreference = 'Stop'

if (-not $ConfigDir -and (Get-Process steam -ErrorAction SilentlyContinue)) { throw 'Steam is running. Exit Steam (Steam menu > Exit), then run this again.' }
if (-not (Test-Path $Exe)) { throw "Launcher not found: $Exe (run build.ps1 first)" }

if (-not $ConfigDir) {
    $steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam').SteamPath -replace '/', '\'
    # The account signed in most recently is the one whose localconfig.vdf changed last.
    $user = Get-ChildItem (Join-Path $steam 'userdata') -Directory |
        Where-Object { Test-Path (Join-Path $_.FullName 'config\localconfig.vdf') } |
        Sort-Object { (Get-Item (Join-Path $_.FullName 'config\localconfig.vdf')).LastWriteTime } |
        Select-Object -Last 1
    if (-not $user) { throw 'No Steam user folder found.' }
    $ConfigDir = Join-Path $user.FullName 'config'
}
$config = $ConfigDir
$file = Join-Path $config 'shortcuts.vdf'

# shortcuts.vdf is binary. Work on it as Latin-1 so every byte survives unchanged.
$latin1 = [Text.Encoding]::GetEncoding(28591)
$text = if (Test-Path $file) { $latin1.GetString([IO.File]::ReadAllBytes($file)) } else { "`0shortcuts`0$([char]8)$([char]8)" }
$end = "$([char]8)$([char]8)"
if (-not $text.EndsWith($end)) { throw "Unexpected format in $file; nothing changed." }

$quotedExe = '"' + $Exe + '"'
if ($text.Contains($latin1.GetString([Text.Encoding]::UTF8.GetBytes($quotedExe)))) { "Already in Steam; nothing changed."; return }

# Any id with the top bit set works; deriving it from the path keeps it stable.
$md5 = [Security.Cryptography.MD5]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($quotedExe + $Name))
$appId = [BitConverter]::ToUInt32($md5, 0) -bor [uint32]2147483648

function Get-Text([string]$key, [string]$value) { [string][char]1 + $key + "`0" + $latin1.GetString([Text.Encoding]::UTF8.GetBytes($value)) + "`0" }
function Get-Number([string]$key, [uint32]$value) { [string][char]2 + $key + "`0" + $latin1.GetString([BitConverter]::GetBytes($value)) }

$indexes = [regex]::Matches($text, "`0(\d+)`0$([char]2)appid`0") | ForEach-Object { [int]$_.Groups[1].Value }
$index = if ($indexes) { ($indexes | Measure-Object -Maximum).Maximum + 1 } else { 0 }

$entry = "`0$index`0" +
    (Get-Number 'appid' $appId) +
    (Get-Text 'AppName' $Name) +
    (Get-Text 'exe' $quotedExe) +
    (Get-Text 'StartDir' ('"' + (Split-Path $Exe) + '\"')) +
    (Get-Text 'icon' $Exe) +
    (Get-Text 'ShortcutPath' '') +
    (Get-Text 'LaunchOptions' '') +
    (Get-Number 'IsHidden' 0) +
    (Get-Number 'AllowDesktopConfig' 1) +
    (Get-Number 'AllowOverlay' 1) +
    (Get-Number 'openvr' 0) +
    (Get-Number 'Devkit' 0) +
    (Get-Text 'DevkitGameID' '') +
    (Get-Number 'DevkitOverrideAppID' 0) +
    (Get-Number 'LastPlayTime' 0) +
    (Get-Text 'FlatpakAppID' '') +
    "`0tags`0$([char]8)$([char]8)"

if (Test-Path $file) {
    $backup = "$file.bak-$(Get-Date -Format yyyyMMdd-HHmmss)"
    Copy-Item $file $backup
    "Backup: $backup"
}
[IO.File]::WriteAllBytes($file, $latin1.GetBytes($text.Substring(0, $text.Length - 2) + $entry + $end))

# Library art, so the Big Picture tile is not blank.
Add-Type -AssemblyName System.Drawing
$grid = Join-Path $config 'grid'
New-Item -ItemType Directory -Force $grid | Out-Null
foreach ($art in @(@('p', 600, 900), @('', 920, 430), @('_hero', 1920, 620))) {
    $suffix, $w, $h = $art
    $bmp = New-Object Drawing.Bitmap $w, $h
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $rect = New-Object Drawing.Rectangle 0, 0, $w, $h
    $sky = New-Object Drawing.Drawing2D.LinearGradientBrush $rect, ([Drawing.Color]::FromArgb(14, 18, 26)), ([Drawing.Color]::FromArgb(110, 130, 150)), 90.0
    $g.FillRectangle($sky, $rect)
    if ($suffix -ne '_hero') {
        $font = New-Object Drawing.Font 'Segoe UI', ([single]($w / 8)), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
        $centre = New-Object Drawing.StringFormat
        $centre.Alignment = 'Center'; $centre.LineAlignment = 'Center'
        $g.DrawString('DEATH FOG', $font, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, 0, $w, $h), $centre)
    }
    $bmp.Save((Join-Path $grid "$appId$suffix.png"), [Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}
"Added '$Name' to Steam ($file). Start Steam and it will be in your library."
