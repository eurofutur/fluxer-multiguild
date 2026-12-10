# Checks Fluxing and every installed extension.
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
& (Join-Path $Root 'fluxing\scripts\doctor.ps1')
exit $LASTEXITCODE
