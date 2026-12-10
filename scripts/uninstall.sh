#!/usr/bin/env bash
# Removes this extension; Fluxing goes too when no other extension is left.
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
ID="$(sed -n 's/^[[:space:]]*"id":[[:space:]]*"\([a-z0-9-]*\)".*/\1/p' "$ROOT/extension/manifest.json" | head -1)"
exec "$ROOT/fluxing/scripts/uninstall.sh" --extension "$ID"
