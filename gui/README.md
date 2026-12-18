# opencode-discord-status GUI

An OpenCode Desktop plugin that adds **Settings → Discord Presence** for the
`opencode-discord-status` daemon in this repository.

## Requirements

- OpenCode Desktop 2.6.4 or newer with the Psychoscript GUI plugin API.
- The `opencode-discord-status` daemon and its `autostart` plugin from this
  repository.

## Install

Add this directory (absolute path) to the `plugins` array in
`~/.config/opencode/opencode.jsonc`, next to the `autostart` entry:

```jsonc
{
  "plugins": [
    { "package": "/absolute/path/to/opencode-discord-status/autostart", "options": {} },
    "/absolute/path/to/opencode-discord-status/gui"
  ]
}
```

No build step is needed. The package ships its server part (`server.ts`) and
its GUI plugin folder (`plugin/`). Open **Settings → Discord Presence**, or run
**OpenCode Discord presence settings** from the command palette.

## Layout

- `plugin/plugin.toml` — GUI plugin manifest (`opencode-discord-status-gui`,
  contract `1.22`, capability `server-write`).
- `plugin/init.js` — window half: registers the settings page and command.
- `plugin/state.js` — RPC-backed settings state, 3-second polling, optimistic
  saves, and rollback on failure.
- `plugin/settings-page.js` — Settings page rendered with built-in `@opencode/ui`
  nodes, including semantic `ui.badge` status, preview, and warning badges.
- `plugin/preview.js` — preview formatting rules shared with the tests.
- `plugin/package.json` — marks the plugin folder as CommonJS.
- `server.ts` — server half: RPC `opencode-discord-status-gui` with `get` and
  `update`, plus its JSON Schema contract.
- `config.ts` — platform config/status paths, tolerant parsing, atomic writes,
  and update merging.

The GUI calls the server plugin over `Server.RpcAsync`. It never reads the
database or Discord directly, and it makes no network requests, runs no shell
commands, and reads no credentials.

## What it controls

- **Enable Discord presence** — off clears the card immediately without stopping
  the daemon; on restores it without restarting OpenCode.
- **Start with OpenCode** — launch the daemon automatically. Turning it off
  stops the supervised daemon; turning it on starts it immediately. This choice
  persists across restarts.
- **Project name / Model / Token count / Estimated cost / Elapsed time** — pick
  the parts shown on the card.
- **Private mode** — replaces the project with `a session` and hides it from the
  idle state line.

The daemon reloads the config on its next poll. The page polls status every 3
seconds and treats status older than 10 seconds as not reporting. The master
switch persists: if presence was off at shutdown, the next OpenCode launch
starts the daemon disabled and it does not connect to Discord; if it was on, the
daemon connects and publishes immediately.

## Files

The daemon owns the format. The plugin only reads/writes these files:

| Platform | Directory |
| --- | --- |
| macOS | `~/Library/Application Support/opencode-discord-status/` |
| Linux | `$XDG_CONFIG_HOME/opencode-discord-status/` (or `~/.config/...`) |
| Windows | `%APPDATA%\opencode-discord-status\` |

- `config.json` — written by the server RPC, watched by the daemon.
- `status.json` — written by the daemon, read by the server RPC.

Both are written atomically with mode `0600`. The plugin makes no network
requests, runs no shell commands, and reads no credentials.

## Development

```sh
npm install
npm test
npm run typecheck
npm run typecheck:gui
npm run check
```

`npm run typecheck` checks the server RPC and TypeScript tests.
`npm run typecheck:gui` checks the CommonJS GUI plugin files against the
OpenCode GUI contract declarations. Tests cover tolerant config parsing,
status validation, RPC schema/update merging, preview formatting, private mode,
and stale status handling.
