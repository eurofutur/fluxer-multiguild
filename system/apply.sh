#!/usr/bin/env bash
# fluxer-multiguild: puts the shim in place for every listed Fluxer install.
# Idempotent. Run as root when the install directory is not writable.
# Usage: apply.sh [--remove]
set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
SHIM="$HERE/app.asar"
LIST="$HERE/dirs.list"
MARKER="fluxer-multiguild-shim-v1"
MODE="${1:-apply}"

is_shim() {
	[ -f "$1" ] && [ "$(stat -c %s "$1")" -lt 262144 ] && grep -aq "$MARKER" "$1"
}

apply_one() {
	local res="$1/resources" keep="$1/resources/fluxer-multiguild"
	if [ ! -e "$res/app.asar" ]; then
		# The package was removed: drop what we left behind.
		rm -rf "$keep"
		return 0
	fi
	if ! is_shim "$res/app.asar"; then
		mkdir -p "$keep"
		mv -f "$res/app.asar" "$keep/app.asar"
	elif [ ! -f "$keep/app.asar" ]; then
		echo "fluxer-multiguild: $1 has the shim but the original app.asar is missing; reinstall the Fluxer package." >&2
		return 1
	fi
	ln -sfn ../app.asar.unpacked "$keep/app.asar.unpacked"
	install -m 0644 "$SHIM" "$res/app.asar"
	echo "fluxer-multiguild: shim applied in $1"
}

remove_one() {
	local res="$1/resources" keep="$1/resources/fluxer-multiguild"
	if is_shim "$res/app.asar" && [ -f "$keep/app.asar" ]; then
		mv -f "$keep/app.asar" "$res/app.asar"
		echo "fluxer-multiguild: original app restored in $1"
	fi
	rm -rf "$keep"
}

[ -f "$LIST" ] || { echo "fluxer-multiguild: $LIST not found" >&2; exit 1; }
status=0
while IFS= read -r dir; do
	[ -n "$dir" ] || continue
	[ -d "$dir/resources" ] || continue
	if [ "$MODE" = "--remove" ]; then remove_one "$dir" || status=1; else apply_one "$dir" || status=1; fi
done <"$LIST"
exit "$status"
