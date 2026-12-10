---
name: fluxer-multiguild
description: Install, update, check or remove the fluxer-multiguild extension for the Fluxer desktop app (Linux; Windows is experimental). It shows the guilds and unread direct messages of all signed-in accounts in the guild column, and runs on Fluxing, an unofficial extension system that its installer puts in place. Use when the user says "install the plugin on my Fluxer", asks to update or remove it, or reports that the account groups are missing in Fluxer.
---

# fluxer-multiguild

Unofficial extension for the official Fluxer desktop app, built on Fluxing
(https://github.com/eurofutur/fluxing, a git submodule in `fluxing/`). Linux is
supported; Windows is experimental (see the end). The repository is
https://github.com/eurofutur/fluxer-multiguild. The only entry points are
`scripts/install.sh`, `scripts/uninstall.sh` and `scripts/doctor.sh`. Do not edit the files of the
Fluxer package by hand.

## Install (Linux)

1. Clone with `git clone --recursive …`, or in an existing clone run
   `git pull --recurse-submodules` (the install script also fetches the submodule if it is empty).
2. Run `scripts/install.sh --all` from it. Do not run it as root.
   - Without a terminal there is no menu: every Fluxer install found is used.
   - To install for some installs only, pass their directories: `scripts/install.sh /usr/lib/fluxer`.
   - To see what would be done and change nothing: `scripts/install.sh --all --dry-run`.
   - A fluxer-multiguild 1.0 installation is taken over; its settings are kept.
3. The script asks for `sudo` once when the shim must be put in a system-wide
   Fluxer. If you cannot type the password, the script prints the exact
   `sudo …/fluxing/scripts/install.sh --system …` command and exits with code 3. Ask
   the user to run that command.
4. Run `scripts/doctor.sh`. It must end with `Result: everything looks fine.`
5. Tell the user to quit Fluxer completely (tray icon > Quit) and start it again.
   Extensions load at start only. They appear in Settings › App settings › Extensions.

The extension shows something only when at least two accounts are signed in.

## Update

In the app: Settings › Extensions › Multiguild › Update, then Restart.
From the repository: `git pull --recurse-submodules && scripts/install.sh --all`, then
restart Fluxer. No `sudo` is needed when the shim is already current.

## Check

Run `scripts/doctor.sh` and report its lines that start with `FAIL`.
The log is in `~/.local/state/fluxing/`.

## Remove

Run `scripts/uninstall.sh`. It removes the extension; when no other Fluxing extension
is left, it also puts the original app file back and removes Fluxing. To turn
Fluxing off for one launch only, start Fluxer with `FLUXING=0`.

## Problems

- No groups appear: run `scripts/doctor.sh`; check that two accounts are signed in and
  that the extension is on in Settings › Extensions; restart Fluxer completely.
- Fluxer shows "Failed to start": tell the user not to press Reset. Quit Fluxer
  and start it again. If it happens again, start it with `FLUXING=0`,
  run `scripts/uninstall.sh`, and open an issue.

## Windows (experimental)

The Windows scripts were written from the official Windows package and have not
been run on a real machine yet. Tell the user so before you start.

1. Ask the user to quit Fluxer completely (tray icon > Quit). The installer
   stops with exit code 4 if Fluxer still runs.
2. From the repository, run `powershell -ExecutionPolicy Bypass -File install.ps1 -All`.
   No administrator rights are needed. `-DryRun` shows what would be done.
3. Run `powershell -ExecutionPolicy Bypass -File doctor.ps1`. It must end with
   `Result: everything looks fine.`
4. Tell the user to start Fluxer.

To remove: quit Fluxer, then run `powershell -ExecutionPolicy Bypass -File uninstall.ps1`.
If Fluxer does not start after the install, run `uninstall.ps1`; if that is not
enough, reinstall Fluxer (the setup program puts the original files back) and
report the problem in an issue.

## Privacy

The extension reads the local Fluxer cache in read-only mode, never reads
tokens and makes no network request. Fluxing checks the GitHub releases of
Fluxing and of each extension at most once a day, and downloads an update only
when the user clicks Update. Do not copy account names, user ids or instance
addresses from the user's machine into an issue or a commit.
