# fluxer-multiguild: puts the shim in place for Fluxer on Windows. Unofficial.
# Usage:
#   apply.ps1                 put the shim in every install listed in roots.txt
#   apply.ps1 -Remove         put the original app back
#   apply.ps1 -Watch -Root R  wait (2 minutes at most) until a Fluxer update has
#                             replaced the app in R, then put the shim back
# An install root is %LOCALAPPDATA%\fluxer_desktop (or fluxer_desktop_canary):
# the directory that contains "current\resources\app.asar".
# Works with Windows PowerShell 5.1. Needs no administrator rights.
param(
	[switch]$Remove,
	[switch]$Watch,
	[string]$Root = ''
)
$ErrorActionPreference = 'Stop'

$Marker = 'fluxer-multiguild-shim-v1'
$PluginDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Shim = Join-Path $PluginDir 'app.asar'
$List = Join-Path $PluginDir 'roots.txt'

function Test-Shim([string]$File) {
	if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return $false }
	if ((Get-Item -LiteralPath $File).Length -ge 262144) { return $false }
	$text = [System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($File))
	return $text.Contains($Marker)
}

# Returns 'applied', 'absent' (no app there) or throws.
function Add-Shim([string]$InstallRoot) {
	$res = Join-Path $InstallRoot 'current\resources'
	$asar = Join-Path $res 'app.asar'
	$keep = Join-Path $res 'fluxer-multiguild'
	$kept = Join-Path $keep 'app.asar'
	if (-not (Test-Path -LiteralPath $asar -PathType Leaf)) { return 'absent' }
	$moved = $false
	if (-not (Test-Shim $asar)) {
		New-Item -ItemType Directory -Force -Path $keep | Out-Null
		if (Test-Path -LiteralPath $kept) { Remove-Item -LiteralPath $kept -Force }
		# Fails when Fluxer runs (the file is in use): nothing has changed then.
		Move-Item -LiteralPath $asar -Destination $kept
		$moved = $true
	} elseif (-not (Test-Path -LiteralPath $kept -PathType Leaf)) {
		throw "$InstallRoot has the shim but the original app.asar is missing. Reinstall Fluxer."
	}
	try {
		# The app looks for "app.asar.unpacked" next to "app.asar": a junction leads to the real one.
		$link = Join-Path $keep 'app.asar.unpacked'
		if (-not (Test-Path -LiteralPath $link)) {
			New-Item -ItemType Junction -Path $link -Target (Join-Path $res 'app.asar.unpacked') | Out-Null
		}
		Copy-Item -LiteralPath $Shim -Destination $asar -Force
	} catch {
		# Never leave Fluxer without its app: put the original back.
		if ($moved -and -not (Test-Path -LiteralPath $asar)) { Move-Item -LiteralPath $kept -Destination $asar }
		throw
	}
	return 'applied'
}

function Remove-Shim([string]$InstallRoot) {
	$res = Join-Path $InstallRoot 'current\resources'
	$asar = Join-Path $res 'app.asar'
	$keep = Join-Path $res 'fluxer-multiguild'
	$kept = Join-Path $keep 'app.asar'
	if ((Test-Shim $asar) -and (Test-Path -LiteralPath $kept -PathType Leaf)) {
		Remove-Item -LiteralPath $asar -Force
		Move-Item -LiteralPath $kept -Destination $asar
		Write-Output "fluxer-multiguild: original app restored in $InstallRoot"
	}
	if (Test-Path -LiteralPath $keep) {
		# Delete the junction itself first, never what it points to.
		$link = Join-Path $keep 'app.asar.unpacked'
		if (Test-Path -LiteralPath $link) { [System.IO.Directory]::Delete($link, $false) }
		Remove-Item -LiteralPath $keep -Recurse -Force
	}
}

function Get-Roots {
	if ($Root -ne '') { return @($Root) }
	if (-not (Test-Path -LiteralPath $List)) { return @() }
	return @(Get-Content -LiteralPath $List | Where-Object { $_.Trim() -ne '' })
}

if (-not (Test-Path -LiteralPath $Shim)) { Write-Error "fluxer-multiguild: $Shim not found"; exit 1 }

if ($Watch) {
	# Started by the plugin when Fluxer quits. If an update is applied, the app
	# directory is replaced and its app.asar is no longer the shim.
	$asar = Join-Path $Root 'current\resources\app.asar'
	$deadline = (Get-Date).AddSeconds(120)
	while ((Get-Date) -lt $deadline) {
		if ((Test-Path -LiteralPath $asar -PathType Leaf) -and -not (Test-Shim $asar)) {
			try { Add-Shim $Root | Out-Null } catch { }
			exit 0
		}
		Start-Sleep -Milliseconds 100
	}
	exit 0
}

$status = 0
foreach ($one in Get-Roots) {
	if (-not (Test-Path -LiteralPath (Join-Path $one 'current\resources'))) { continue }
	try {
		if ($Remove) {
			Remove-Shim $one
		} elseif ((Add-Shim $one) -eq 'applied') {
			Write-Output "fluxer-multiguild: shim applied in $one"
		}
	} catch {
		Write-Output "fluxer-multiguild: $one : $($_.Exception.Message)"
		$status = 1
	}
}
exit $status
