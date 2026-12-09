# fluxer-multiguild

Show the communities (guilds) of **all your signed-in accounts** in the Fluxer desktop app's guild column, one framed group per account.

*Français : affiche dans la colonne de gauche de Fluxer les guildes de tous tes comptes connectés (instance officielle et instances auto-hébergées), un cadre par compte. Un clic bascule sur le bon compte et ouvre la guilde.*

> Unofficial project. Not affiliated with, endorsed by, or supported by Fluxer.
> Fluxer allows modified clients on fluxer.com ([help page](https://fluxer.com/help/third-party-clients)). On an instance run by someone else, its admins set the rules.

## What it does

- The Fluxer desktop app keeps several accounts connected, on the official instance and on self-hosted ones, but shows the guilds of one account at a time.
- With this plugin, the guild column also shows the guilds of the other accounts. Each account gets its own frame, with the account avatar on top.
- A guild that two of your accounts have joined appears twice, once per account.
- Nothing moves or flickers when you switch accounts: each group keeps its position and its guild order, and the app's short-lived top notice bar is held back during the switch.
- Drag a group by its account avatar to change the order; the order is remembered.
- Click a guild of another account: Fluxer switches to that account and opens the guild. The page fades out, the clicked guild shows a loader (a pie that fills), a waiting screen shows the account you are going to ("Login", its picture, its name, and a small animation: a paddler drops into the Fluxer waves and paddles away while they widen), and the new page fades in once it is loaded.
- Mention counts and unread marks of the other accounts appear on their guilds.
- Fluxer keeps updating normally (package updates and the daily interface updates).

Limits of version 1: Linux only. No drag and drop and no context menu on the guilds of other accounts. Their folders are shown flat.

## Install

Requirements: Linux, the Fluxer desktop app (Stable and/or Canary), `bash`, and `sudo` when Fluxer is installed system-wide.

```sh
git clone https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
./install.sh
```

Then quit Fluxer completely (tray icon > Quit) and start it again.

`./install.sh` finds Fluxer in the usual places. In a terminal, a menu lists the installs found (for example Stable and Canary):

| Key | Action |
|---|---|
| Up / Down | Move |
| Space | Select or unselect |
| `a` | Select all |
| Enter | Confirm |
| `q` | Cancel |

An install that you unselect gets its original app back. `./install.sh --all` skips the menu.

To see what the installer would do without changing anything, run `./install.sh --dry-run` (the menu still works).

For another location, pass the directory that contains `resources/`:

```sh
./install.sh /path/to/fluxer
```

### For an AI agent asked to "install the plugin on my Fluxer"

1. Clone this repository and run `./install.sh --all` from it. Do not run it as root. Without a terminal there is no menu: every Fluxer install found is used. To install for some of them only, pass their directories.
2. The script asks for `sudo` once. If you cannot type the password, the script prints the exact `sudo …/install.sh --system …` command and exits with code 3: ask the user to run that command, then run `./doctor.sh`.
3. `./doctor.sh` must end with `Result: everything looks fine.`
4. Tell the user to quit Fluxer completely and start it again. The plugin loads at start only.
5. The plugin needs at least two signed-in accounts to show anything.

Do not edit files of the Fluxer package by hand; `install.sh`, `uninstall.sh` and `doctor.sh` are the only entry points.

## Update, check, remove

| Task | Command |
|---|---|
| Update the plugin | `git pull && ./install.sh` |
| Preview an install, change nothing | `./install.sh --dry-run` |
| Check the installation | `./doctor.sh` |
| Turn it off for one launch | `FLUXER_MULTIGUILD=0 fluxer` |
| Remove everything | `./uninstall.sh` |

`./uninstall.sh` restores the original app file and deletes every file the plugin installed.

## How it works

1. **Shim.** `install.sh` moves the app archive `resources/app.asar` to `resources/fluxer-multiguild/app.asar` and puts a very small archive in its place (`shim/`). The shim loads the plugin from `~/.local/share/fluxer-multiguild/`, then starts the original app. If the plugin fails, the app starts as usual.
2. **Pacman hook.** On Arch-based systems, a hook puts the shim back after each Fluxer package update. On other distributions, and for a Fluxer you installed in your own directory, run `./install.sh` again after a Fluxer update.
3. **Data.** The desktop app already keeps the guild list of every background account in a local cache (`account-engine-cache.sqlite3` in the Fluxer profile). The plugin opens this file read-only.
4. **Display.** The plugin adds its groups to the guild column. It finds the column through the `data-flx` attributes that Fluxer publishes for themes.
5. **Order.** The app page has no web storage, so the page sends the order of the groups to the main-process side of the plugin, which writes it to the profile directory.
6. **Click.** Once the app has fully started, the plugin calls the app's own "switch to another account and open this page" function. It finds this function by source path through the `module-map.json` file that ships with each Fluxer build, so it follows the daily interface updates.

## Privacy and safety

- No network request of its own, no telemetry, no remote code, no automatic update. Guild icons load from your instances exactly as Fluxer loads them.
- The plugin never reads, stores or sends account tokens. From the app's in-memory account list it reads only the active account, the account order and each instance's media address (to load icons).
- The plugin runs inside Fluxer with the same rights as Fluxer. Read the code before you install it: `plugin/` is four short files.
- The order of the groups is saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).
- Logs: `~/.local/state/fluxer-multiguild/`. They contain no account data.

## When something goes wrong

- **No groups appear.** Run `./doctor.sh`. You need at least two signed-in accounts. Restart Fluxer completely after the install.
- **Groups appear but clicking does nothing.** A Fluxer update moved an internal function. `./doctor.sh` reports it. Update the plugin (`git pull && ./install.sh`) or open an issue.
- **Fluxer shows "Failed to start".** Do not press Reset. Quit Fluxer and start it again: the plugin detects the failed start and skips its risky step once. If it happens again, start with `FLUXER_MULTIGUILD=0 fluxer`, run `./uninstall.sh` and open an issue.
- **Fluxer does not start at all.** Start it once with `FLUXER_MULTIGUILD=0 fluxer`. If that works, run `./uninstall.sh` and open an issue.
- **After a Fluxer package update on a system without pacman**, run `./install.sh` again.

## Development

```sh
node --test test/          # unit tests (Node >= 22.5)
node tools/pack-shim.mjs   # rebuild shim/app.asar after a change in shim/
```

No dependency and no build step. `shim/app.asar` is committed so that the installer needs only `bash`; a test checks that it matches its sources.

## License

AGPL-3.0-or-later. See `LICENSE`.
