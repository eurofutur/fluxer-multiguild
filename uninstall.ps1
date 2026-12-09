# fluxer-multiguild uninstaller for Windows: restores the original app and
# removes every file the plugin installed. Quit Fluxer first.
#   powershell -ExecutionPolicy Bypass -File uninstall.ps1
$ErrorActionPreference = 'Stop'

$PluginDir = Join-Path $env:LOCALAPPDATA 'fluxer-multiguild'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$apply = Join-Path $PluginDir 'apply.ps1'

if (Test-Path -LiteralPath $apply) {
	& $apply -Remove
	if ($LASTEXITCODE -ne 0) { Write-Host 'The original app could not be restored. Quit Fluxer completely, then run this script again.'; exit 1 }
}
Remove-ItemProperty -Path $RunKey -Name 'fluxer-multiguild' -ErrorAction SilentlyContinue
if (Test-Path -LiteralPath $PluginDir) { Remove-Item -LiteralPath $PluginDir -Recurse -Force }
Get-ChildItem -LiteralPath $env:APPDATA -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^fluxer' } | ForEach-Object {
	foreach ($name in @('fluxer-multiguild.json', 'fluxer-multiguild.loading')) {
		$file = Join-Path $_.FullName $name
		if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
	}
}
Write-Host 'fluxer-multiguild removed. Start Fluxer again.'
