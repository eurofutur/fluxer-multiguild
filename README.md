<p align="center">
  <img src="docs/logo.svg" alt="Multiguild" width="300">
</p>

<h1 align="center">Multiguild</h1>

<p align="center">
  <b>All your Fluxer accounts at once</b><br>
  <a href="https://github.com/eurofutur/fluxer-multiguild/releases"><img src="https://img.shields.io/github/v/release/eurofutur/fluxer-multiguild?style=flat-square&label=Release" alt="Latest release"></a>
  <a href="https://github.com/eurofutur/fluxing"><img src="https://img.shields.io/badge/Fluxing-extension-4641d9?style=flat-square" alt="A Fluxing extension"></a>
  <img src="https://img.shields.io/badge/Linux-supported-2ea44f?style=flat-square" alt="Linux supported">
  <img src="https://img.shields.io/badge/Windows-experimental-f0b232?style=flat-square" alt="Windows experimental">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-yellow?style=flat-square" alt="AGPL-3.0"></a>
</p>

<p align="center">
  <img src="docs/screenshot.png" alt="The guild column with one framed group per account" width="640">
</p>

Fluxer keeps several accounts signed in but shows one at a time. Multiguild shows them all, in the same window:

- **Guilds** of every account in the guild column, one framed group per account. Click one to switch account and open it.
- **Direct messages** of every account in one list, unread ones at the top of the column.
- **Friends** and friend requests of every account in the friends view, with a filter by account.
- **Personal notes** of every account, one row each, with the account and instance name.
- **Calls**: Fluxer hangs up when it changes account, so Multiguild asks first.
- **Which account**: `@name` in the title bar; *Add friend* says which account sends, hover to pick another.

Drag a group to move it. Right click a group to hide its account, right click the column to show it again. Options and a diagnostic are in *Settings › Extensions › Multiguild*.

> [!NOTE]
> Unofficial, not affiliated with Fluxer. Makes no network request of its own. [Privacy and how it works](docs/details.md).

## Install

One line (needs `git`):

```sh
curl -fsSL https://raw.githubusercontent.com/eurofutur/fluxing/main/scripts/get.sh | bash -s -- fluxer-multiguild
```

Or from a clone:

```sh
git clone --recursive https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
scripts/install.sh
```

Then quit Fluxer completely (tray icon › Quit) and start it again. Windows: quit Fluxer, then `powershell -ExecutionPolicy Bypass -File scripts\install.ps1` from a clone (experimental, no admin rights). You need at least two accounts signed in.

> [!TIP]
> Update from the app: *Settings › Extensions › Multiguild › Update* (update Fluxing first if it asks), or run the one line again. From a clone: `git pull --recurse-submodules && scripts/install.sh`. Remove with `scripts/uninstall.sh`. Coming from 1.0: just run the installer, your settings are kept.

## Development

`node --test test/` (Node ≥ 22.5). No dependency, no build. The extension is in `extension/`: `page-*.js` and `style-*.css`, loaded in order in the page. There is no main-process part: Fluxing (1.3 or later) reads the account cache and keeps the settings. Built on [Fluxing](https://github.com/eurofutur/fluxing).
