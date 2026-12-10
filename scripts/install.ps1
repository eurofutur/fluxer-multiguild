# Installs Fluxing (when missing or older) and this extension. Options: see fluxing\scripts\install.ps1.
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not (Test-Path -LiteralPath (Join-Path $Root 'fluxing\scripts\install.ps1'))) { git -C $Root submodule update --init fluxing }
& (Join-Path $Root 'fluxing\scripts\install.ps1') -Extension (Join-Path $Root 'extension') @args
exit $LASTEXITCODE
