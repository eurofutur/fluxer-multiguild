#!/usr/bin/env bash
# fluxer-multiguild installer. Unofficial, not affiliated with Fluxer.
# Usage: ./install.sh [--all] [--dry-run] [FLUXER_DIR...]
#   FLUXER_DIR: a Fluxer install directory (the one that contains "resources/").
#   Without directories, the usual Linux locations are searched.
#   In a terminal, a menu lets you choose among the installs found
#   (Up/Down: move, Space: select, Enter: confirm). --all skips the menu.
#   Without a terminal (script, AI agent), every install found is used.
#   --dry-run shows the menu and what would be done, and changes nothing.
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
	install -m 0755 "$HERE/system/apply.sh" "$SYSTEM_DIR/apply.sh"
	# An install that was chosen before and is not chosen now gets its original app back.
	if [ -f "$SYSTEM_DIR/dirs.list" ]; then "$SYSTEM_DIR/apply.sh" --remove >/dev/null; fi
	install -m 0644 "$HERE/shim/app.asar" "$SYSTEM_DIR/app.asar"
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
choose_all=0
dry_run=0
args=()
for arg in "$@"; do
	case "$arg" in
		--all) choose_all=1 ;;
		--dry-run | -n) dry_run=1 ;;
		-*) fail "unknown option: $arg" ;;
		*) args+=("$arg") ;;
	esac
done
found=()
if [ "${#args[@]}" -gt 0 ]; then candidates=("${args[@]}"); else candidates=("${DEFAULT_DIRS[@]}"); fi
for dir in "${candidates[@]}"; do
	dir="$(readlink -f "$dir" 2>/dev/null || true)"
	[ -n "$dir" ] || continue
	if [ -f "$dir/resources/app.asar" ]; then found+=("$dir"); fi
done
[ "${#found[@]}" -gt 0 ] || fail "no Fluxer install found. Pass its directory: ./install.sh /path/to/fluxer"

has_shim() {
	[ "$(stat -c %s "$1/resources/app.asar")" -lt 262144 ] && grep -aq "fluxer-multiguild-shim" "$1/resources/app.asar"
}

# Menu: Up/Down (or k/j) to move, Space to select, a for all, Enter to confirm, q to cancel.
# Reads the keyboard from the terminal and fills the "dirs" array.
choose_dirs() {
	local count="${#found[@]}" cursor=0 key rest i mark pointer note
	local -a picked=()
	for i in "${!found[@]}"; do picked[i]=1; done
	exec 3<>/dev/tty
	printf 'Choose where to install the plugin.\n  Up/Down: move   Space: select   a: all   Enter: confirm   q: cancel\n' >&3
	printf '\033[?25l' >&3
	trap 'printf "\033[?25h" >/dev/tty' EXIT
	while :; do
		for i in "${!found[@]}"; do
			if [ "${picked[i]}" -eq 1 ]; then mark='x'; else mark=' '; fi
			if [ "$i" -eq "$cursor" ]; then pointer='>'; else pointer=' '; fi
			if has_shim "${found[i]}"; then note='  (plugin already installed)'; else note=''; fi
			printf '\r\033[K %s [%s] %s%s\n' "$pointer" "$mark" "${found[i]}" "$note" >&3
		done
		IFS= read -rsn1 key <&3 || key='q'
		case "$key" in
			$'\033')
				rest=''
				IFS= read -rsn2 -t 0.2 rest <&3 || true
				case "$rest" in
					'[A' | 'OA') cursor=$(((cursor + count - 1) % count)) ;;
					'[B' | 'OB') cursor=$(((cursor + 1) % count)) ;;
				esac
				;;
			k) cursor=$(((cursor + count - 1) % count)) ;;
			j) cursor=$(((cursor + 1) % count)) ;;
			' ') picked[cursor]=$((1 - picked[cursor])) ;;
			a) for i in "${!found[@]}"; do picked[i]=1; done ;;
			'') break ;;
			q)
				printf '\033[?25h' >&3
				say "Cancelled. Nothing was changed."
				exit 0
				;;
		esac
		printf '\033[%dA' "$count" >&3
	done
	printf '\033[?25h' >&3
	trap - EXIT
	exec 3>&-
	dirs=()
	for i in "${!found[@]}"; do
		if [ "${picked[i]}" -eq 1 ]; then dirs+=("${found[i]}"); fi
	done
}

dirs=("${found[@]}")
if [ "$choose_all" -eq 0 ] && [ -t 0 ] && [ -t 1 ]; then
	choose_dirs
	if [ "${#dirs[@]}" -eq 0 ] && [ "$dry_run" -eq 0 ]; then
		say "Nothing selected. Nothing was changed. To remove the plugin, run ./uninstall.sh"
		exit 0
	fi
fi
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
PLUGIN_DIR="$DATA_HOME/fluxer-multiguild"

if [ "$dry_run" -eq 1 ]; then
	say "Dry run: nothing is changed. A real run would do this:"
	if [ -L "$PLUGIN_DIR" ]; then
		say "  - leave the plugin directory as is (development symlink): $PLUGIN_DIR"
	else
		say "  - copy the 4 plugin files to $PLUGIN_DIR"
	fi
	need_root=0
	for dir in "${found[@]}"; do
		chosen=0
		for picked_dir in "${dirs[@]}"; do [ "$picked_dir" = "$dir" ] && chosen=1; done
		if [ "$chosen" -eq 1 ]; then
			[ -w "$dir/resources" ] || need_root=1
			if has_shim "$dir"; then
				say "  - $dir: the plugin is already installed; put the current shim again"
			else
				say "  - $dir: move resources/app.asar to resources/fluxer-multiguild/app.asar, put the shim in its place"
			fi
		elif has_shim "$dir"; then
			[ -w "$dir/resources" ] || need_root=1
			say "  - $dir: not selected; put the original app back"
		else
			say "  - $dir: not selected; leave it untouched"
		fi
	done
	if [ "$need_root" -eq 1 ]; then
		say "  - ask for sudo once (the Fluxer install directory belongs to root)"
		if command -v pacman >/dev/null 2>&1; then
			say "  - write the pacman hook $HOOK and the helper files in $SYSTEM_DIR"
		else
			say "  - write the helper files in $SYSTEM_DIR (no pacman: no hook)"
		fi
	else
		say "  - no root needed; helper files go to $PLUGIN_DIR/system"
	fi
	say "  - run ./doctor.sh"
	exit 0
fi

say "Installing for:"
printf '  %s\n' "${dirs[@]}"

# 2. User part: the plugin itself (no root).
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
	install -m 0755 "$HERE/system/apply.sh" "$SYSTEM_DIR/apply.sh"
	if [ -f "$SYSTEM_DIR/dirs.list" ]; then "$SYSTEM_DIR/apply.sh" --remove >/dev/null; fi
	install -m 0644 "$HERE/shim/app.asar" "$SYSTEM_DIR/app.asar"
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
