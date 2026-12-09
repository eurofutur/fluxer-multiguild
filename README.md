<p align="center">
  <img src="docs/logo.svg" alt="fluxer-multiguild" width="320">
</p>

<h1 align="center">fluxer-multiguild</h1>

<p align="center">
  <b>All your Fluxer accounts. One guild column.</b><br>
  A plugin for the official Fluxer desktop app on Linux.
</p>

<p align="center">
  <i>Toutes les guildes de tous tes comptes Fluxer dans la même colonne, un cadre par compte.</i>
</p>

---

<p align="center">
  <img src="docs/screenshot.png" alt="The Fluxer guild column with one framed group per account" width="720"><br>
  <sub>Three accounts, three framed groups. Here, account pictures are replaced by numbers and guild icons by letters.</sub>
</p>

Fluxer keeps several accounts signed in, on the official instance and on self-hosted ones. But it shows the guilds of one account at a time. This plugin shows them all.

## Why you want it

- **Every guild, always visible.** One framed group per account, with the account avatar on top.
- **One click.** Click a guild of another account: Fluxer switches account and opens it.
- **No flicker.** Groups keep their position and their order. The page fades during the switch, with a small waiting animation.
- **Your order.** Drag a group by its avatar. The order is remembered.
- **Nothing missed.** Mentions and unread marks of the other accounts show on their guilds.
- **Fluxer stays official.** The app keeps updating normally. The plugin stays in place.
- **Private.** No network request, no telemetry, no token access.

A guild that two of your accounts have joined appears twice, once per account.

## Install

```sh
git clone https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
./install.sh
```

Then quit Fluxer completely (tray icon > Quit) and start it again.

You need Linux, the Fluxer desktop app (Stable and/or Canary), `bash`, and `sudo` when Fluxer is installed system-wide.

The installer finds your Fluxer installs and shows a menu:

| Key | Action |
|---|---|
| Up / Down | Move |
| Space | Select or unselect |
| `a` | Select all |
| Enter | Confirm |
| `q` | Cancel |

- An install that you unselect gets its original app back.
- The menu shows the app icons when the terminal can show pictures (kitty, Ghostty, Konsole, WezTerm). `FLUXER_MULTIGUILD_IMAGES=none` turns them off.
- For another location, pass the directory that contains `resources/`: `./install.sh /path/to/fluxer`

**With an AI agent:** say "install the plugin on my Fluxer" and give it this repository. Its instructions are in [`skills/fluxer-multiguild/SKILL.md`](skills/fluxer-multiguild/SKILL.md). To have the skill in every Claude Code session, copy that directory to `~/.claude/skills/`.

## Commands

| Task | Command |
|---|---|
| Update the plugin | `git pull && ./install.sh` |
| Preview an install, change nothing | `./install.sh --dry-run` |
| Install everywhere, no menu | `./install.sh --all` |
| Check the installation | `./doctor.sh` |
| Turn it off for one launch | `FLUXER_MULTIGUILD=0 fluxer` |
| Remove everything | `./uninstall.sh` |

`./uninstall.sh` restores the original app file and deletes every file the plugin installed.

## Privacy and safety

- No network request of its own, no telemetry, no remote code, no automatic update. Guild icons load from your instances exactly as Fluxer loads them.
- The plugin never reads, stores or sends account tokens. From the app's account list it reads only the active account, the account order and the addresses of each instance.
- The plugin runs inside Fluxer with the same rights as Fluxer. Read the code before you install it: `plugin/` is four short files.
- The order of the groups is saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).
- Logs are in `~/.local/state/fluxer-multiguild/`. They contain no account data.

## Problems

| Symptom | What to do |
|---|---|
| No groups appear | Run `./doctor.sh`. You need at least two signed-in accounts. Restart Fluxer completely after the install. |
| Clicking a guild does nothing | A Fluxer update moved an internal function; `./doctor.sh` reports it. Update the plugin or open an issue. |
| Fluxer shows "Failed to start" | Do not press Reset. Quit Fluxer and start it again: the plugin skips its risky step once. If it happens again, see the next line. |
| Fluxer does not start | Start it with `FLUXER_MULTIGUILD=0 fluxer`. If that works, run `./uninstall.sh` and open an issue. |
| Groups are gone after a Fluxer update, on a system without pacman | Run `./install.sh` again. |

## Limits

- Linux only.
- No context menu and no drag and drop on the guilds of the other accounts.
- The folders of the other accounts are shown flat.

<details>
<summary><b>How it works</b></summary>

1. **Shim.** `install.sh` moves the app archive `resources/app.asar` to `resources/fluxer-multiguild/app.asar` and puts a very small archive in its place (`shim/`). The shim loads the plugin from `~/.local/share/fluxer-multiguild/`, then starts the original app. If the plugin fails, the app starts as usual.
2. **Pacman hook.** On Arch-based systems, a hook puts the shim back after each Fluxer package update. On other distributions, and for a Fluxer in your own directory, run `./install.sh` again after a Fluxer update.
3. **Data.** The desktop app already keeps the guild list of every background account in a local cache (`account-engine-cache.sqlite3` in the Fluxer profile). The plugin opens this file read-only.
4. **Display.** The plugin adds its groups to the guild column. It finds the column through the `data-flx` attributes that Fluxer publishes for themes.
5. **Order.** The app page has no web storage, so the page sends the order of the groups to the main-process side of the plugin, which writes it to the profile directory.
6. **Click.** Once the app has fully started, the plugin calls the app's own "switch to another account and open this page" function. It finds this function by source path through the `module-map.json` file that ships with each Fluxer build, so it follows the daily interface updates.

</details>

<details>
<summary><b>Development</b></summary>

```sh
node --test test/          # unit tests (Node >= 22.5)
node tools/pack-shim.mjs   # rebuild shim/app.asar after a change in shim/
```

No dependency and no build step. `shim/app.asar` is committed so that the installer needs only `bash`; a test checks that it matches its sources.

</details>

## License and status

AGPL-3.0-or-later. See `LICENSE`.

Unofficial project. Not affiliated with, endorsed by, or supported by Fluxer. Fluxer allows modified clients on fluxer.com ([help page](https://fluxer.com/help/third-party-clients)). On an instance run by someone else, its admins set the rules.
