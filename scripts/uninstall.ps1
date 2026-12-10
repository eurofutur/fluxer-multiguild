# Removes this extension; Fluxing goes too when no other extension is left.
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$id = (Get-Content -LiteralPath (Join-Path $Root 'extension\manifest.json') -Raw | ConvertFrom-Json).id
& (Join-Path $Root 'fluxing\scripts\uninstall.ps1') -Extension $id
exit $LASTEXITCODE
