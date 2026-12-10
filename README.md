<p align="center">
  <img src="docs/logo.svg" alt="fluxer-multiguild" width="320">
</p>

<h1 align="center">fluxer-multiguild</h1>

<p align="center">
  <b>All your Fluxer accounts and guilds in one place</b>
</p>

---

<p align="center">
  <img src="docs/screenshot.png" alt="The Fluxer guild column with one framed group per account" width="720"><br>
  <sub>Three accounts, three framed groups.</sub>
</p>

Fluxer keeps several accounts signed in, on the official instance and on self-hosted ones. But it shows the guilds of one account at a time. This extension shows them all, with the unread direct messages of every account.

It is an extension for [Fluxing](https://github.com/eurofutur/fluxing), an unofficial extension system for Fluxer. The installer puts Fluxing in place first if it is missing.

## Install

**Linux**

```sh
git clone --recursive https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
./install.sh
```

Then quit Fluxer completely (tray icon > Quit) and start it again. You will find it in *Settings › App settings › Extensions*.

**Windows** (experimental: written from the official Windows package, not yet run on a real machine)

Quit Fluxer completely (tray icon > Quit), then in PowerShell:

```powershell
git clone --recursive https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
powershell -ExecutionPolicy Bypass -File install.ps1
```

Then start Fluxer. No administrator rights are needed.

**Update.** *Settings › Extensions › Multiguild › Update* when a new release is out. You can also run `git pull --recurse-submodules && ./install.sh` again.

**From 1.0.** Just run the new installer. It takes over the 1.0 installation, and your group order and hidden accounts are kept.

## Use

- **Guilds.** Every account has a framed group in the guild column. Click a guild of another account to switch to that account and open it.
- **Direct messages.** Unread ones of the other accounts appear at the top of the guild column. All of them are in the home page's list, sorted by last message with the active account's. The account picture is at the bottom left.
- **Active account.** `@name` is shown in the title bar, next to the instance name.
- **Friends.** *Online*, *All* and *Pending* also list the friends and requests of the other accounts, one section per account, each row marked "on name@instance". A filter under the search box (*ALL* by default) narrows every tab to one account. *Add friend* says which account sends the request ("as @name"); hover it to pick another account.
- **Groups.** Drag a group to move it; a bar shows where it will land. Right click a group to hide its account. Right click in the guild column to show it again.
- **Settings.** *Settings › Extensions › Multiguild* (gear icon) has the accounts, the display options and a diagnostic.

## Privacy and safety

- **Network.** The extension makes no network request of its own. Pictures load from your instances exactly as Fluxer loads them.
- **Fluxing's network use.** Fluxing checks the GitHub releases of this repository once a day, and downloads one only when you click *Update*. See [its README](https://github.com/eurofutur/fluxing#privacy-and-safety).
- **Tokens.** The extension never reads, stores or sends account tokens. From the app's account list it reads only the active account, the account order and the addresses of each instance.
- **Rights.** It runs inside Fluxer with the same rights as Fluxer. Read the code before you install it: `extension/` holds the main-process part (`main.cjs`, `cache.cjs`, `diagnostics.cjs`) and the page part and its styles, split by topic (`page-01-core.js` … `page-11-settings.js`, `style-01-column.css` … `style-08-friends.css`, loaded in that order).
- **Settings file.** The order of the groups, the hidden accounts and the display options are saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).

<details>
<summary><b>How it works</b></summary>

1. **Fluxing.** It loads the extension into the app (see [how Fluxing works](https://github.com/eurofutur/fluxing#how-it-works)).
2. **Data.** The desktop app already keeps the guild list of every background account in a local cache (`account-engine-cache.sqlite3` in the Fluxer profile). The extension opens this file read-only. Unread messages and mentions come from the app's own account engine.
3. **Display.** The extension adds its groups to the guild column. It finds the column through the `data-flx` attributes that Fluxer publishes for themes.
4. **Click.** Once the app has fully started, the extension calls the app's own "switch to another account and open this page" function. It finds this function by source path through the `module-map.json` file that ships with each Fluxer build, so it follows the daily interface updates.

</details>

<details>
<summary><b>Development</b></summary>

```sh
node --test test/          # unit tests (Node >= 22.5)
```

No dependency and no build step. Fluxing has its own tests in `fluxing/`.

</details>

## License and status

AGPL-3.0-or-later. See `LICENSE`.

Unofficial project. Not affiliated with, endorsed by, or supported by Fluxer. Fluxer allows modified clients on fluxer.com ([help page](https://fluxer.com/help/third-party-clients)). On an instance run by someone else, its admins set the rules.
