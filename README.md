<p align="center">
  <img src="docs/logo.svg" alt="fluxer-multiguild" width="320">
</p>

<h1 align="center">Multiguild</h1>

<p align="center">
  <b>All your Fluxer accounts at once</b>
</p>

<p align="center">
  <a href="https://github.com/eurofutur/fluxer-multiguild/releases"><img src="https://img.shields.io/github/v/release/eurofutur/fluxer-multiguild?style=flat-square&label=Release" alt="Latest release"></a>
  <a href="https://github.com/eurofutur/fluxing"><img src="https://img.shields.io/badge/Fluxing-extension-4641d9?style=flat-square" alt="A Fluxing extension"></a>
  <img src="https://img.shields.io/badge/Linux-supported-2ea44f?style=flat-square&logo=linux&logoColor=white" alt="Linux supported">
  <img src="https://img.shields.io/badge/Windows-experimental-f0b232?style=flat-square&logo=windows&logoColor=white" alt="Windows experimental">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-yellow?style=flat-square" alt="License AGPL-3.0"></a>
</p>

---

<p align="center">
  <img src="docs/screenshot.png" alt="The Fluxer guild column with one framed group per account" width="720"><br>
  <sub>Three accounts, three framed groups.</sub>
</p>

Fluxer keeps several accounts signed in, on the official instance and on self-hosted ones, but shows one account at a time. Multiguild shows them all: every account's guilds in the guild column, its direct messages, its friends and friend requests, and always which account you are acting as. It is an extension for [Fluxing](https://github.com/eurofutur/fluxing), an unofficial extension system for the Fluxer desktop app.

> [!NOTE]
> Unofficial. Not affiliated with, endorsed by, or supported by Fluxer. Fluxer allows modified clients on fluxer.com ([help page](https://fluxer.com/help/third-party-clients)); an instance run by someone else sets its own rules.

## Features

- **Guilds.** One framed group per account in the guild column. Click a guild of another account to switch to that account and open it; a loader and a short waiting screen cover the switch.
- **Direct messages.** Unread ones of the other accounts at the top of the guild column; all of them in the home page's list, sorted by last message with the active account's, each with the account picture at the bottom left.
- **Friends.** *Online*, *All* and *Pending* also list the friends and requests of the other accounts, one section per account, with their presence. A filter under the search box (*ALL* by default) narrows every tab to one account.
- **Which account.** `@name` in the title bar next to the instance name. *Add friend* says "as @name"; hover it to send the request from another account. Every friend row of another account is marked "on name@instance".
- **Mentions and unread marks** on the guilds and direct messages of the other accounts.
- **Your layout.** Drag a group to move it; a bar shows where it will land. Right click a group to hide its account, right click the column to show it again.
- **Settings.** *Settings › Extensions › Multiguild*: the accounts, the display options and a diagnostic.
- **No network request of its own.** Everything comes from the app's local cache and its account engine.

## Getting started

### Prerequisites

- The Fluxer desktop app, on Linux (Windows is experimental: written from the official package, not yet run on a real machine).
- `git` and `bash`. Node.js 22.5 or newer is used when present; otherwise the scripts use the Fluxer binary itself.
- At least two accounts signed in: with one, there is nothing extra to show.

### Install

```sh
git clone --recursive https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
./install.sh
```

The installer puts Fluxing in place first if it is missing or older, then the extension. It asks for `sudo` once when Fluxer is installed system-wide, and runs the doctor. Then quit Fluxer completely (tray icon › Quit) and start it again.

> [!TIP]
> `./install.sh --all --dry-run` shows what would be done and changes nothing. `./doctor.sh` must end with `Result: everything looks fine.`

On Windows, quit Fluxer, then in PowerShell: `powershell -ExecutionPolicy Bypass -File install.ps1`. No administrator rights are needed.

### Update

From the app: *Settings › Extensions › Multiguild › Update*, then *Restart*. Fluxing checks the GitHub releases at most once a day; nothing is downloaded without your click. If an update needs a newer Fluxing, update Fluxing first (its card is at the start of the grid).

From the repository: `git pull --recurse-submodules && ./install.sh`.

> [!NOTE]
> **Coming from 1.0?** Just run the new installer. It takes over the 1.0 installation; your group order and hidden accounts are kept.

### Remove

`./uninstall.sh` removes the extension and its settings. When no other Fluxing extension is left, it also puts the original app file back and removes Fluxing. `FLUXING=0` in the environment turns everything off for one launch.

## Privacy and safety

> [!IMPORTANT]
> The extension runs inside Fluxer with the same rights as Fluxer. Read the code before you install it: `extension/` holds the main-process part (`main.cjs`, `cache.cjs`, `diagnostics.cjs`), the page part split by topic (`page-01-core.js` … `page-11-settings.js`) and its styles (`style-01-column.css` … `style-08-friends.css`).

- **Network.** The extension makes no request of its own. Pictures load from your instances exactly as Fluxer loads them. Fluxing checks this repository's GitHub releases once a day and downloads one only when you click *Update* ([details](https://github.com/eurofutur/fluxing#privacy-and-safety)).
- **Tokens.** Never read, stored or sent. From the app's account list, the extension reads only the active account, the account order and the addresses of each instance.
- **Cache.** The extension opens the app's local cache (`account-engine-cache.sqlite3` in the Fluxer profile) read-only: guild lists, direct message channels, friends and requests, presence.
- **Settings.** The order of the groups, the hidden accounts and the display options are saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).

## How it works

1. **Fluxing** loads the extension into the app ([how Fluxing works](https://github.com/eurofutur/fluxing#how-it-works)).
2. **Data.** The desktop app already keeps the guilds, direct messages, friends and presence of every background account in its local cache; the extension reads that file. Unread messages and mentions come from the app's own account engine.
3. **Display.** The extension adds to the guild column, the direct message list, the friends view and the title bar. It finds them through the `data-flx` attributes that Fluxer publishes for themes, and draws its rows with the app's own classes so that they match.
4. **Switching.** To open something of another account, the extension calls the app's own "switch to this account and open this page" function, found by source path through the `module-map.json` that ships with each Fluxer build.

## Development

```sh
node --test test/          # unit tests (Node >= 22.5)
```

No dependency and no build step. Fluxing has its own tests in `fluxing/`. To work on the extension without reinstalling, make `~/.local/share/fluxing/extensions/fluxer-multiguild` a symbolic link to `extension/`; the installer leaves such a link alone.
