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

Fluxer keeps several accounts signed in, on the official instance and on self-hosted ones. But it shows the guilds of one account at a time. The plugin only shows them. *Not a single other network request is made.*

## Install

**Linux**

```sh
git clone https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
./install.sh
```

Then quit Fluxer completely (tray icon > Quit) and start it again.

**Windows** (experimental: written from the official Windows package, not yet run on a real machine)

Quit Fluxer completely (tray icon > Quit), then in PowerShell:

```powershell
git clone https://github.com/eurofutur/fluxer-multiguild.git
cd fluxer-multiguild
powershell -ExecutionPolicy Bypass -File install.ps1
```

Then start Fluxer. No administrator rights are needed.

## Privacy and safety

- No network request of its own, no telemetry, no remote code, no automatic update. Guild icons load from your instances exactly as Fluxer loads them.
- The plugin never reads, stores or sends account tokens. From the app's account list it reads only the active account, the account order and the addresses of each instance.
- The plugin runs inside Fluxer with the same rights as Fluxer. Read the code before you install it: `plugin/` is four short files.
- The order of the groups and the hidden accounts are saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).
- Logs are in `~/.local/state/fluxer-multiguild/` (Windows: `%LOCALAPPDATA%\fluxer-multiguild\logs`). They contain no account data.

<details>
<summary><b>How it works</b></summary>

1. **Shim.** `install.sh` moves the app archive `resources/app.asar` to `resources/fluxer-multiguild/app.asar` and puts a very small archive in its place (`shim/`). The shim loads the plugin from `~/.local/share/fluxer-multiguild/`, then starts the original app. If the plugin fails, the app starts as usual.
2. **Windows.** The same shim goes into `%LOCALAPPDATA%\fluxer_desktop\current\resources`. A Fluxer update replaces that whole directory, so the plugin starts a small hidden script when Fluxer quits; it puts the shim back as soon as the new version is in place. A start-up entry (your user only) does the same at sign-in, as a second chance.
3. **Pacman hook.** On Arch-based systems, a hook puts the shim back after each Fluxer package update. On other distributions, and for a Fluxer in your own directory, run `./install.sh` again after a Fluxer update.
4. **Data.** The desktop app already keeps the guild list of every background account in a local cache (`account-engine-cache.sqlite3` in the Fluxer profile). The plugin opens this file read-only.
5. **Display.** The plugin adds its groups to the guild column. It finds the column through the `data-flx` attributes that Fluxer publishes for themes.
6. **Order.** The app page has no web storage, so the page sends the order of the groups and the hidden accounts to the main-process side of the plugin, which writes it to the profile directory. Right click on a group hides its account; right click in the guild column shows it again.
7. **Click.** Once the app has fully started, the plugin calls the app's own "switch to another account and open this page" function. It finds this function by source path through the `module-map.json` file that ships with each Fluxer build, so it follows the daily interface updates.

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
