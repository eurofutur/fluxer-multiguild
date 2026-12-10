# Installs Fluxing (when missing or older) and this extension. Options: see fluxing\install.ps1.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Test-Path -LiteralPath (Join-Path $Here 'fluxing\install.ps1'))) { git -C $Here submodule update --init fluxing }
& (Join-Path $Here 'fluxing\install.ps1') -Extension (Join-Path $Here 'extension') @args
exit $LASTEXITCODE
