#!/usr/bin/env bash
# fluxer-multiguild diagnostic. Usage: ./doctor.sh [FLUXER_DIR...]
set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DEFAULT_DIRS=(/usr/lib/fluxer /opt/fluxer /opt/Fluxer /opt/fluxer-bin /usr/lib/fluxer-canary /opt/fluxer-canary /opt/fluxer-canary-bin)

dirs=()
if [ "$#" -gt 0 ]; then candidates=("$@"); else candidates=("${DEFAULT_DIRS[@]}"); fi
for dir in "${candidates[@]}"; do
	dir="$(readlink -f "$dir" 2>/dev/null || true)"
	if [ -n "$dir" ] && [ -d "$dir/resources" ]; then dirs+=("$dir"); fi
done

SCRIPT="$HERE/plugin/doctor.cjs"
if command -v node >/dev/null 2>&1 && node -e 'require("node:sqlite")' >/dev/null 2>&1; then
	exec node "$SCRIPT" "${dirs[@]}"
fi
# No recent Node: use the Fluxer binary itself as a Node runtime.
for dir in "${dirs[@]}"; do
	for exe in "$dir"/fluxer "$dir"/fluxer-canary "$dir"/Fluxer; do
		if [ -x "$exe" ]; then ELECTRON_RUN_AS_NODE=1 exec "$exe" "$SCRIPT" "${dirs[@]}"; fi
	done
done
echo "fluxer-multiguild: no Node runtime found to run the diagnostic." >&2
exit 2
