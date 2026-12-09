# fluxer-multiguild installer for Windows. Unofficial, not affiliated with Fluxer.
# Usage (in PowerShell, from this directory):
#   powershell -ExecutionPolicy Bypass -File install.ps1 [-All] [-DryRun] [FLUXER_ROOT...]
#   FLUXER_ROOT: a Fluxer install root, the directory that contains "current\resources".
#   Without roots, the usual places in %LOCALAPPDATA% are searched.
#   -All skips the question. -DryRun changes nothing.
# Needs no administrator rights: Fluxer is installed in your user profile.
param(
	[switch]$All,
	[switch]$DryRun,
	[Parameter(ValueFromRemainingArguments = $true)][string[]]$Roots
)
$ErrorActionPreference = 'Stop'

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginDir = Join-Path $env:LOCALAPPDATA 'fluxer-multiguild'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$Marker = 'fluxer-multiguild-shim-v1'

function Test-Shim([string]$File) {
	if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return $false }
	if ((Get-Item -LiteralPath $File).Length -ge 262144) { return $false }
	return [System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($File)).Contains($Marker)
}

# 1. Find the Fluxer installs.
if (-not $Roots -or $Roots.Count -eq 0) {
	$Roots = @('fluxer_desktop', 'fluxer_desktop_canary', 'fluxer_app') | ForEach-Object { Join-Path $env:LOCALAPPDATA $_ }
}
$found = @()
foreach ($one in $Roots) {
	if (Test-Path -LiteralPath (Join-Path $one 'current\resources\app.asar')) { $found += (Resolve-Path -LiteralPath $one).Path }
}
if ($found.Count -eq 0) { Write-Error 'fluxer-multiguild: no Fluxer install found. Pass its root: install.ps1 C:\path\to\fluxer_desktop'; exit 1 }

# 2. Choose.
$chosen = $found
if (-not $All -and $found.Count -gt 1 -and [Environment]::UserInteractive) {
	Write-Host 'Where do you want the plugin?'
	for ($i = 0; $i -lt $found.Count; $i++) {
		$note = ''
		if (Test-Shim (Join-Path $found[$i] 'current\resources\app.asar')) { $note = '  (plugin installed)' }
		Write-Host ("  {0}. {1}{2}" -f ($i + 1), $found[$i], $note)
	}
	$answer = Read-Host 'Numbers separated by spaces (Enter = all)'
	if ($answer.Trim() -ne '') {
		$chosen = @()
		foreach ($part in ($answer -split '[ ,]+')) {
			$n = 0
			if ([int]::TryParse($part, [ref]$n) -and $n -ge 1 -and $n -le $found.Count) { $chosen += $found[$n - 1] }
		}
	}
}

if ($DryRun) {
	Write-Host 'Dry run: nothing is changed. A real run would do this:'
	Write-Host "  - copy the plugin files to $PluginDir"
	foreach ($one in $found) {
		if ($chosen -contains $one) { Write-Host "  - ${one}: move current\resources\app.asar to current\resources\fluxer-multiguild\app.asar, put the shim in its place" }
		else { Write-Host "  - ${one}: not selected; put the original app back if the plugin is there" }
	}
	Write-Host '  - add a start-up entry (your user only) that puts the shim back after a Fluxer update'
	exit 0
}
if ($chosen.Count -eq 0) { Write-Host 'Nothing selected. Nothing was changed. To remove the plugin, run uninstall.ps1'; exit 0 }

# 3. Fluxer must be closed: Windows does not let a running app's files be moved.
$running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
	$p = $null
	try { $p = $_.Path } catch { }
	if (-not $p) { return $false }
	foreach ($one in $found) { if ($p.StartsWith($one, [System.StringComparison]::OrdinalIgnoreCase)) { return $true } }
	return $false
})
if ($running.Count -gt 0) {
	Write-Host 'Fluxer is running. Quit it completely (tray icon > Quit), then run this script again.'
	exit 4
}

# 4. The plugin files.
New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null
foreach ($file in @('main.cjs', 'cache.cjs', 'paths.cjs', 'renderer.js', 'style.css', 'doctor.cjs')) {
	Copy-Item -LiteralPath (Join-Path $Here "plugin\$file") -Destination (Join-Path $PluginDir $file) -Force
}
Copy-Item -LiteralPath (Join-Path $Here 'windows\apply.ps1') -Destination (Join-Path $PluginDir 'apply.ps1') -Force
Copy-Item -LiteralPath (Join-Path $Here 'shim\app.asar') -Destination (Join-Path $PluginDir 'app.asar') -Force
Write-Host "Plugin installed in $PluginDir"

# 5. The shim. An install chosen before and not chosen now gets its original app back.
$apply = Join-Path $PluginDir 'apply.ps1'
if (Test-Path -LiteralPath (Join-Path $PluginDir 'roots.txt')) { & $apply -Remove | Out-Null }
Set-Content -LiteralPath (Join-Path $PluginDir 'roots.txt') -Value $chosen -Encoding UTF8
& $apply
if ($LASTEXITCODE -ne 0) { Write-Host 'The shim could not be put in place. Is Fluxer still running?'; exit 1 }

# 6. After a Fluxer update the shim is gone. It is put back when Fluxer quits
#    for the update (see main.cjs) and, as a second chance, each time you sign in.
$command = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $apply + '"'
Set-ItemProperty -Path $RunKey -Name 'fluxer-multiguild' -Value $command

Write-Host ''
Write-Host 'Done. Start Fluxer. To check the installation, run doctor.ps1'
