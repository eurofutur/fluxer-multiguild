#!/usr/bin/env bash
# fluxer-multiguild installer. Unofficial, not affiliated with Fluxer.
# Usage: ./install.sh [FLUXER_DIR...]
#   FLUXER_DIR: a Fluxer install directory (the one that contains "resources/").
#   Without arguments, the usual Linux locations are searched.
set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
SYSTEM_DIR="/usr/local/lib/fluxer-multiguild"
HOOK="/etc/pacman.d/hooks/fluxer-multiguild.hook"
DEFAULT_DIRS=(/usr/lib/fluxer /opt/fluxer /opt/Fluxer /opt/fluxer-bin /usr/lib/fluxer-canary /opt/fluxer-canary /opt/fluxer-canary-bin)

say() { printf '%s\n' "$*"; }
fail() { printf 'fluxer-multiguild: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || fail "only Linux is supported for now."

if [ "${1:-}" = "--system" ]; then
	# Root part: shim + pacman hook. Called by the user part through sudo.
	shift
	[ "$(id -u)" -eq 0 ] || fail "--system must run as root."
	install -d -m 0755 "$SYSTEM_DIR"
	install -m 0644 "$HERE/shim/app.asar" "$SYSTEM_DIR/app.asar"
	install -m 0755 "$HERE/system/apply.sh" "$SYSTEM_DIR/apply.sh"
	printf '%s\n' "$@" >"$SYSTEM_DIR/dirs.list"
	"$SYSTEM_DIR/apply.sh"
	if command -v pacman >/dev/null 2>&1; then
		install -d -m 0755 "$(dirname "$HOOK")"
		{
			printf '# fluxer-multiguild: puts the shim back after a Fluxer package update.\n'
			printf '[Trigger]\nOperation = Install\nOperation = Upgrade\nOperation = Remove\nType = Path\n'
			for dir in "$@"; do printf 'Target = %s/resources/app.asar\n' "${dir#/}"; done
			printf '\n[Action]\nDescription = Re-applying the fluxer-multiguild shim...\nWhen = PostTransaction\nExec = %s/apply.sh\n' "$SYSTEM_DIR"
		} >"$HOOK"
		say "fluxer-multiguild: pacman hook installed ($HOOK)"
	else
		say "fluxer-multiguild: no pacman here. After a Fluxer package update, run ./install.sh again."
	fi
	exit 0
fi

[ "$(id -u)" -ne 0 ] || fail "run ./install.sh as your normal user; it asks for sudo itself."

# 1. Find the Fluxer installs.
dirs=()
if [ "$#" -gt 0 ]; then candidates=("$@"); else candidates=("${DEFAULT_DIRS[@]}"); fi
for dir in "${candidates[@]}"; do
	dir="$(readlink -f "$dir" 2>/dev/null || true)"
	[ -n "$dir" ] || continue
	if [ -f "$dir/resources/app.asar" ]; then dirs+=("$dir"); fi
done
[ "${#dirs[@]}" -gt 0 ] || fail "no Fluxer install found. Pass its directory: ./install.sh /path/to/fluxer"
say "Fluxer installs found:"
printf '  %s\n' "${dirs[@]}"

# 2. User part: the plugin itself (no root).
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
PLUGIN_DIR="$DATA_HOME/fluxer-multiguild"
if [ -L "$PLUGIN_DIR" ]; then
	say "Plugin directory is a symlink (development setup), left as is: $PLUGIN_DIR"
else
	install -d -m 0755 "$PLUGIN_DIR"
	for file in main.cjs cache.cjs renderer.js style.css; do
		install -m 0644 "$HERE/plugin/$file" "$PLUGIN_DIR/$file"
	done
	say "Plugin installed in $PLUGIN_DIR"
fi

# 3. System part: shim (+ pacman hook). Needs root unless the installs are yours.
need_root=0
for dir in "${dirs[@]}"; do [ -w "$dir/resources" ] || need_root=1; done
if [ "$need_root" -eq 0 ]; then
	# Installs you own (not from a system package): no root and no package hook.
	SYSTEM_DIR="$DATA_HOME/fluxer-multiguild/system"
	install -d -m 0755 "$SYSTEM_DIR"
	install -m 0644 "$HERE/shim/app.asar" "$SYSTEM_DIR/app.asar"
	install -m 0755 "$HERE/system/apply.sh" "$SYSTEM_DIR/apply.sh"
	printf '%s\n' "${dirs[@]}" >"$SYSTEM_DIR/dirs.list"
	"$SYSTEM_DIR/apply.sh"
	say "No package hook for this kind of install: after a Fluxer update, run ./install.sh again."
else
	say "The shim goes into the Fluxer install directory: root is needed once."
	if ! sudo "$HERE/install.sh" --system "${dirs[@]}"; then
		say ""
		say "Could not get root. Run this command yourself, then run ./doctor.sh:"
		say "  sudo $HERE/install.sh --system ${dirs[*]}"
		exit 3
	fi
fi

say ""
"$HERE/doctor.sh" "${dirs[@]}" || true
say ""
say "Done. Quit Fluxer completely (tray icon > Quit) and start it again."
