#!/usr/bin/env bash
# Installs Fluxing (when missing or older) and this extension. Options: see fluxing/scripts/install.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
if [ ! -f "$ROOT/fluxing/scripts/install.sh" ] && [ -e "$ROOT/.git" ]; then git -C "$ROOT" submodule update --init fluxing; fi
[ -f "$ROOT/fluxing/scripts/install.sh" ] || { echo "The fluxing folder is empty. Run: git submodule update --init" >&2; exit 1; }
exec "$ROOT/fluxing/scripts/install.sh" --extension "$ROOT/extension" "$@"
