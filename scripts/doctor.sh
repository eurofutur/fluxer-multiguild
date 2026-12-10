#!/usr/bin/env bash
# Checks Fluxing and every installed extension.
set -euo pipefail
ROOT="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
exec "$ROOT/fluxing/scripts/doctor.sh" "$@"
