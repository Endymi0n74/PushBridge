[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$startCmd = Join-Path $PSScriptRoot 'Demarrer-PushBridge.cmd'
$stopCmd = Join-Path $PSScriptRoot 'Arreter-PushBridge.cmd'
$autostartScript = Join-Path $PSScriptRoot 'pushbridge-autostart.vbs'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$startupDir = [Environment]::GetFolderPath('Startup')
$desktopDir = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell

foreach ($required in @($startCmd, $stopCmd, $autostartScript, $wscript)) {
    if (-not (Test-Path -LiteralPath $required)) { throw "Fichier introuvable : $required" }
}

function New-Shortcut {
    param(
        [string]$Path,
        [string]$Target,
        [string]$Arguments = '',
        [string]$WorkingDirectory = '',
        [string]$Description = ''
    )
    $shortcut = $shell.CreateShortcut($Path)
    $shortcut.TargetPath = $Target
    if ($Arguments) { $shortcut.Arguments = $Arguments }
    if ($WorkingDirectory) { $shortcut.WorkingDirectory = $WorkingDirectory }
    if ($Description) { $shortcut.Description = $Description }
    $shortcut.Save()
}

$autostartLink = Join-Path $startupDir 'PushBridge.lnk'
New-Shortcut -Path $autostartLink -Target $wscript -Arguments ('"' + $autostartScript + '"') -WorkingDirectory $root -Description "Démarrer PushBridge à l'ouverture de session (0.0.0.0:8787)"

New-Shortcut -Path (Join-Path $desktopDir 'PushBridge - Démarrer.lnk') -Target $startCmd -WorkingDirectory $root -Description 'Démarrer le serveur PushBridge (0.0.0.0:8787)'
New-Shortcut -Path (Join-Path $desktopDir 'PushBridge - Arrêter.lnk') -Target $stopCmd -WorkingDirectory $root -Description 'Arrêter le serveur PushBridge'

Write-Host "Démarrage automatique : $autostartLink"
Write-Host "Raccourcis du Bureau : PushBridge - Démarrer.lnk, PushBridge - Arrêter.lnk"
