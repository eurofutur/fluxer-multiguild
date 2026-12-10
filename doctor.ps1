# Checks Fluxing and every installed extension.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
& (Join-Path $Here 'fluxing\doctor.ps1')
exit $LASTEXITCODE
