#!/usr/bin/env bash
# fluxer-multiguild uninstaller: restores the original app and removes every file it installed.
set -euo pipefail

SYSTEM_DIR="/usr/local/lib/fluxer-multiguild"
HOOK="/etc/pacman.d/hooks/fluxer-multiguild.hook"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
STATE_HOME="${XDG_STATE_HOME:-$HOME/.local/state}"
PLUGIN_DIR="$DATA_HOME/fluxer-multiguild"

if [ "${1:-}" = "--system" ]; then
	[ "$(id -u)" -eq 0 ] || { echo "fluxer-multiguild: --system must run as root." >&2; exit 1; }
	[ -x "$SYSTEM_DIR/apply.sh" ] && "$SYSTEM_DIR/apply.sh" --remove
	rm -f "$HOOK"
	rm -rf "$SYSTEM_DIR"
	exit 0
fi

if [ -x "$PLUGIN_DIR/system/apply.sh" ]; then "$PLUGIN_DIR/system/apply.sh" --remove; fi
if [ -e "$SYSTEM_DIR" ] || [ -e "$HOOK" ]; then
	if ! sudo "$(readlink -f "$0")" --system; then
		echo "Could not get root. Run: sudo $(readlink -f "$0") --system" >&2
		exit 3
	fi
fi
if [ -L "$PLUGIN_DIR" ]; then rm -f "$PLUGIN_DIR"; else rm -rf "$PLUGIN_DIR"; fi
rm -rf "$STATE_HOME/fluxer-multiguild"
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}"/fluxer*/fluxer-multiguild.json "${XDG_CONFIG_HOME:-$HOME/.config}"/fluxer*/fluxer-multiguild.loading
echo "fluxer-multiguild removed. Restart Fluxer."
