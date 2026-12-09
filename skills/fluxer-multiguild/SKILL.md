---
name: fluxer-multiguild
description: Install, update, check or remove the fluxer-multiguild plugin for the Fluxer desktop app (Linux; Windows is experimental). The plugin shows the guilds of all signed-in accounts in the guild column. Use when the user says "install the plugin on my Fluxer", asks to update or remove it, or reports that the account groups are missing in Fluxer.
---

# fluxer-multiguild

Unofficial plugin for the official Fluxer desktop app. Linux is supported. Windows is experimental (see the end). The repository is
https://github.com/eurofutur/fluxer-multiguild. The only entry points are `install.sh`,
`uninstall.sh` and `doctor.sh`. Do not edit the files of the Fluxer package by hand.

## Install (Linux)

1. Clone the repository, or go to an existing clone and run `git pull`.
2. Run `./install.sh --all` from it. Do not run it as root.
   - Without a terminal there is no menu: every Fluxer install found is used.
   - To install for some installs only, pass their directories: `./install.sh /usr/lib/fluxer`.
   - To see what would be done and change nothing: `./install.sh --all --dry-run`.
3. The script asks for `sudo` once when Fluxer is installed system-wide. If you cannot
   type the password, the script prints the exact `sudo …/install.sh --system …`
   command and exits with code 3. Ask the user to run that command.
4. Run `./doctor.sh`. It must end with `Result: everything looks fine.`
5. Tell the user to quit Fluxer completely (tray icon > Quit) and start it again.
   The plugin loads at start only.

The plugin shows something only when at least two accounts are signed in.

## Update

Run `git pull && ./install.sh --all`, then tell the user to restart Fluxer.
No `sudo` is needed when the shim did not change.

## Check

Run `./doctor.sh` and report its lines that start with `FAIL` or `WARN`.
The log is in `~/.local/state/fluxer-multiguild/`.

## Remove

Run `./uninstall.sh`. It restores the original app file and deletes every file
the plugin installed. To turn the plugin off for one launch only, start Fluxer
with `FLUXER_MULTIGUILD=0`.

## Problems

- No groups appear: run `./doctor.sh`; check that two accounts are signed in;
  restart Fluxer completely.
- Fluxer shows "Failed to start": tell the user not to press Reset. Quit Fluxer
  and start it again. If it happens again, start it with `FLUXER_MULTIGUILD=0`,
  run `./uninstall.sh`, and open an issue.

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

The plugin reads the local Fluxer cache in read-only mode. It never reads
tokens and makes no network request. Do not copy account names, user ids or
instance addresses from the user's machine into an issue or a commit.
