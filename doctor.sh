#!/usr/bin/env bash
# Checks Fluxing and every installed extension.
set -euo pipefail
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
exec "$HERE/fluxing/doctor.sh" "$@"
