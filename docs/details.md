# Multiguild: privacy, and how it works

## Privacy and safety

> [!IMPORTANT]
> The extension runs in the app's page and can reach your accounts there; since 1.5 it has no main-process part, so no access to your files or programs. Read the code before you install it: `extension/` holds the page part split by topic (`page-01-core.js` … `page-12-call.js`) and its styles (`style-01-column.css` … `style-09-call.css`).

- **Network.** The extension makes no request of its own. Pictures load from your instances exactly as Fluxer loads them. Fluxing checks this repository's GitHub releases once a day and downloads one only when you click *Update* ([details](https://github.com/eurofutur/fluxing#privacy-and-safety)).
- **Tokens.** Never read, stored or sent. From the app's account list, the extension reads only the active account, the account order and the addresses of each instance.
- **Cache.** Fluxing opens the app's local cache (`account-engine-cache.sqlite3` in the Fluxer profile) read-only and gives the extension: guild lists, direct message channels, friends and requests, presence.
- **Settings.** The order of the groups, the hidden accounts and the display options are saved in `fluxer-multiguild.json` in the Fluxer profile directory (`~/.config/fluxer*/`).

## How it works

1. **Fluxing** loads the extension into the app ([how Fluxing works](https://github.com/eurofutur/fluxing#how-it-works)).
2. **Data.** The desktop app already keeps the guilds, direct messages, friends and presence of every background account in its local cache; Fluxing reads that file for the extension. Unread messages and mentions come from the app's own account engine.
3. **Display.** The extension adds to the guild column, the direct message list, the friends view and the title bar. It finds them through the `data-flx` attributes that Fluxer publishes for themes, and draws its rows with the app's own classes so that they match.
4. **Switching.** To open something of another account, the extension calls the app's own "switch to this account and open this page" function, found by source path through the `module-map.json` that ships with each Fluxer build.
5. **Calls.** Fluxer hangs up when it changes account, and its live connection moves to the other account, so a call cannot be kept. During a call, the extension asks before it switches. It covers what you open through the extension, not Fluxer's own account switcher.
