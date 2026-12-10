#!/usr/bin/env bash
# Installs Fluxing (when missing or older) and this extension. Options: see fluxing/install.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
if [ ! -f "$HERE/fluxing/install.sh" ] && [ -e "$HERE/.git" ]; then git -C "$HERE" submodule update --init fluxing; fi
[ -f "$HERE/fluxing/install.sh" ] || { echo "The fluxing folder is empty. Run: git submodule update --init" >&2; exit 1; }
exec "$HERE/fluxing/install.sh" --extension "$HERE/extension" "$@"
