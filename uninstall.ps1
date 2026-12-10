# Removes this extension; Fluxing goes too when no other extension is left.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$id = (Get-Content -LiteralPath (Join-Path $Here 'extension\manifest.json') -Raw | ConvertFrom-Json).id
& (Join-Path $Here 'fluxing\uninstall.ps1') -Extension $id
exit $LASTEXITCODE
