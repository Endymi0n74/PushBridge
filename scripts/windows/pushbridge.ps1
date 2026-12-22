[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('start', 'stop', 'restart', 'status')]
    [string]$Action = 'status'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$ServerEntry = Join-Path $Root 'server\src\index.js'
$DataDir = Join-Path $Root 'server\data'
$PidFile = Join-Path $DataDir 'pushbridge.pid'
$OutLog = Join-Path $DataDir 'pushbridge.log'
$ErrLog = Join-Path $DataDir 'pushbridge.err.log'
$PrevOutLog = Join-Path $DataDir 'pushbridge.prev.log'
$PrevErrLog = Join-Path $DataDir 'pushbridge.prev.err.log'
$FailureLog = Join-Path $DataDir 'pushbridge-start-error.log'
$ListenHost = '0.0.0.0'
$Port = 8787
$HealthUrl = "http://127.0.0.1:$Port/api/health"
$EntryPattern = [regex]::Escape($Root).Replace('\\', '[\\/]') + '[\\/]server[\\/]src[\\/]index\.js'

function Get-NodePath {
    $candidates = @((Join-Path $env:ProgramFiles 'nodejs\node.exe'))
    if (${env:ProgramFiles(x86)}) {
        $candidates += (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')
    }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    $command = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    return $null
}

function Get-ProcessCommandLine([int]$ProcessId) {
    try {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop
        if ($process -and $process.CommandLine) { return [string]$process.CommandLine }
    } catch { }
    return ''
}

function Test-IsPushBridgeProcess([int]$ProcessId) {
    return ((Get-ProcessCommandLine $ProcessId) -match $EntryPattern)
}

function Get-Listener {
    try {
        $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
        foreach ($connection in $connections) {
            if ($connection.OwningProcess -gt 0) {
                return [pscustomobject]@{
                    ProcessId = [int]$connection.OwningProcess
                    LocalAddress = [string]$connection.LocalAddress
                }
            }
        }
        return $null
    } catch { }

    $lines = & netstat.exe -ano -p TCP 2>$null
    foreach ($line in $lines) {
        if ($line -match "^\s*TCP\s+(\S+):$Port\s+\S+\s+LISTENING\s+(\d+)\s*$") {
            return [pscustomobject]@{
                ProcessId = [int]$Matches[2]
                LocalAddress = [string]$Matches[1]
            }
        }
    }
    return $null
}

function Test-IsNetworkBind([string]$LocalAddress) {
    return ($LocalAddress -eq '0.0.0.0' -or $LocalAddress -eq '::' -or $LocalAddress -eq '[::]')
}

function Test-Health {
    try {
        $response = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        return ($response -and $response.ok -eq $true)
    } catch {
        return $false
    }
}

function Write-StartFailure([string]$Message) {
    try {
        if (-not (Test-Path -LiteralPath $DataDir)) {
            New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
        }
        $lines = @("[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message")
        if (Test-Path -LiteralPath $ErrLog) {
            $tail = Get-Content -LiteralPath $ErrLog -Tail 10 -ErrorAction SilentlyContinue
            if ($tail) { $lines += $tail }
        }
        Add-Content -LiteralPath $FailureLog -Value $lines -Encoding UTF8
    } catch { }
}

function Start-PushBridge {
    $listener = Get-Listener
    if ($listener) {
        if (Test-IsPushBridgeProcess $listener.ProcessId) {
            if (Test-IsNetworkBind $listener.LocalAddress) {
                Write-Host "PushBridge est déjà en cours d'exécution sur http://${ListenHost}:$Port (PID $($listener.ProcessId))."
                return $true
            }
            Write-Host "PushBridge tourne déjà mais écoute uniquement sur $($listener.LocalAddress):$Port. Arrêtez-le puis relancez-le pour écouter sur ${ListenHost}."
            return $false
        }
        Write-Host "Le port $Port est déjà utilisé par un autre programme (PID $($listener.ProcessId)). Démarrage impossible."
        return $false
    }

    $node = Get-NodePath
    if (-not $node) {
        Write-Host "Node.js est introuvable. Installez Node.js 22.13 ou plus récent."
        Write-StartFailure "Node.js introuvable."
        return $false
    }

    if (-not (Test-Path -LiteralPath $DataDir)) {
        New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
    }
    if (Test-Path -LiteralPath $OutLog) {
        Copy-Item -LiteralPath $OutLog -Destination $PrevOutLog -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $ErrLog) {
        Copy-Item -LiteralPath $ErrLog -Destination $PrevErrLog -Force -ErrorAction SilentlyContinue
    }

    $env:HOST = $ListenHost
    $env:PORT = [string]$Port
    $env:PUSHBridge_DATA_DIR = $DataDir
    $env:NODE_OPTIONS = ''

    try {
        $process = Start-Process -FilePath $node -ArgumentList @($ServerEntry) -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog -PassThru -ErrorAction Stop
    } catch {
        Write-Host "Impossible de lancer Node.js : $($_.Exception.Message)"
        Write-StartFailure "Impossible de lancer Node.js : $($_.Exception.Message)"
        return $false
    }
    Set-Content -LiteralPath $PidFile -Value $process.Id -Encoding ASCII

    $deadline = (Get-Date).AddSeconds(15)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        if ($process.HasExited) { break }
        if (Test-Health) { $healthy = $true; break }
        Start-Sleep -Milliseconds 300
    }

    if (-not $healthy) {
        Write-Host "PushBridge n'a pas démarré correctement."
        if (Test-Path -LiteralPath $ErrLog) {
            Get-Content -LiteralPath $ErrLog -Tail 10 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $_" }
        }
        Write-StartFailure "PushBridge n'a pas démarré correctement (voir $ErrLog)."
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
        Remove-Item -LiteralPath $PidFile -ErrorAction SilentlyContinue
        return $false
    }

    Remove-Item -LiteralPath $FailureLog -ErrorAction SilentlyContinue
    Write-Host "PushBridge démarré sur http://${ListenHost}:$Port (PID $($process.Id))."
    Write-Host "Journal : $OutLog"
    return $true
}

function Stop-PushBridge {
    $targets = @()
    $listener = Get-Listener
    if ($listener) {
        if (Test-IsPushBridgeProcess $listener.ProcessId) {
            $targets += $listener.ProcessId
        } else {
            Write-Host "Le port $Port est utilisé par un autre programme (PID $($listener.ProcessId)). Arrêt refusé."
            return $false
        }
    }

    if (Test-Path -LiteralPath $PidFile) {
        $rawPid = Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1
        $parsedPid = 0
        if ([int]::TryParse([string]$rawPid, [ref]$parsedPid) -and $parsedPid -gt 0 -and ($targets -notcontains $parsedPid)) {
            if ((Test-IsPushBridgeProcess $parsedPid) -and (Get-Process -Id $parsedPid -ErrorAction SilentlyContinue)) {
                $targets += $parsedPid
            }
        }
    }

    if ($targets.Count -eq 0) {
        Remove-Item -LiteralPath $PidFile -ErrorAction SilentlyContinue
        Write-Host "PushBridge n'est pas en cours d'exécution."
        return $true
    }

    foreach ($targetPid in $targets) {
        Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
    }

    $deadline = (Get-Date).AddSeconds(5)
    while ((Get-Date) -lt $deadline -and (Get-Listener)) {
        Start-Sleep -Milliseconds 200
    }
    Remove-Item -LiteralPath $PidFile -ErrorAction SilentlyContinue

    if (Get-Listener) {
        Write-Host "Impossible de libérer le port $Port."
        return $false
    }

    Write-Host "PushBridge arrêté."
    return $true
}

function Show-PushBridgeStatus {
    $listener = Get-Listener
    if (-not $listener) {
        Write-Host "PushBridge est arrêté."
        return $false
    }
    if (-not (Test-IsPushBridgeProcess $listener.ProcessId)) {
        Write-Host "Le port $Port est utilisé par un autre programme (PID $($listener.ProcessId))."
        return $false
    }
    if (-not (Test-IsNetworkBind $listener.LocalAddress)) {
        Write-Host "PushBridge écoute uniquement en local sur $($listener.LocalAddress):$Port (PID $($listener.ProcessId))."
        return $false
    }
    if (Test-Health) {
        Write-Host "PushBridge fonctionne sur http://${ListenHost}:$Port (PID $($listener.ProcessId))."
        return $true
    }
    Write-Host "PushBridge écoute sur le port $Port mais le test de santé a échoué (PID $($listener.ProcessId))."
    return $false
}

switch ($Action) {
    'start' {
        if (Start-PushBridge) { exit 0 } else { exit 1 }
    }
    'stop' {
        if (Stop-PushBridge) { exit 0 } else { exit 1 }
    }
    'restart' {
        if (-not (Stop-PushBridge)) { exit 1 }
        Start-Sleep -Milliseconds 500
        if (Start-PushBridge) { exit 0 } else { exit 1 }
    }
    'status' {
        if (Show-PushBridgeStatus) { exit 0 } else { exit 1 }
    }
}
