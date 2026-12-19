# opencode-discord-status

[![CI](https://github.com/openplugins-io/opencode-discord-status/actions/workflows/ci.yml/badge.svg)](https://github.com/openplugins-io/opencode-discord-status/actions/workflows/ci.yml)

![opencode-discord-status](assets/preview.jpg)

Discord Rich Presence for [OpenCode](https://opencode.ai). Your Discord profile
shows the project you are in, the model doing the work, the token count, and the
session cost.

```
Playing OpenCode
Working on: opencode-discord-status
DeepSeek V4.1 Flash | 12.3K tokens | $0.0421
```

Cost comes from OpenCode's session accounting. When OpenCode reports zero
(flat-rate and subscription plans), the daemon estimates it from the signed-in
OpenCode Console's average cost per token for that model, including cache reads.
The estimate is prefixed with `~`, for example `~$2.47`; it is a list-cost
estimate, not an amount charged.

It reads OpenCode's local SQLite database and talks to the Discord desktop app
over its local IPC socket. No plugin, no server connection, no bot token, and no
network traffic.

Full setup: **[SETUP.md](SETUP.md)**. OpenCode agents can load the
`setup-opencode-discord-status` skill in `.opencode/skills/`.

## Install from OpenPlugins

Browse plugins inside OpenCode Desktop by installing the marketplace plugin:

```sh
opencode plugin add github:openplugins-io/opencode-marketplace
```

Open **Settings → Marketplace** and choose **Discord Presence**; its detail view links to these manual setup instructions.

## Quick start

### 1. Build and run

```sh
git clone https://github.com/openplugins-io/opencode-discord-status.git
cd opencode-discord-status
go build -trimpath -o bin/opencode-discord-status .
./bin/opencode-discord-status
```

It ships with a shared Discord application ID, so there is nothing to configure.
OpenCode and Discord must be running on the same machine.

To use your own application name instead, create one at the
[Discord Developer Portal](https://discord.com/developers/applications) and pass
`--client-id`.

### 2. Verify

```sh
./bin/opencode-discord-status -once
```

That prints the card it would publish, without touching Discord:

```
Working on: opencode-discord-status
DeepSeek V4.1 Flash | 12.3K tokens | $0.0421
```

In Discord, enable **User Settings → Activity Privacy → Display current activity
as a status message**.

## Run only while OpenCode is open

Add the `autostart` plugin to the global `plugins` array:

```jsonc
{
  "package": "/absolute/path/to/opencode-discord-status/autostart",
  "options": {}
}
```

OpenCode starts the watcher when it starts and kills it when it exits. There is
no launchd job, and no `opencode-discord-status` process exists while OpenCode
is closed. The plugin checks every two seconds and restarts the watcher if it
crashes.

The watcher is started with `--exit-when-closed`, so it also clears the card and
exits if it is ever orphaned. The desktop app's `opencode-cli serve --service`
child is ignored because it can outlive the app; on macOS, closing the window is
not quitting — use ⌘Q.

To disable it temporarily, set `"options": { "enabled": false }`; set it back to
`true` or remove the option to re-enable.

## Settings page

The repo also ships an OpenCode Desktop 2.6+ GUI plugin that adds **Settings →
Discord Presence**. It enables/disables the card and chooses which fields appear
without editing JSON.

Add the absolute `gui` directory to `plugins`, next to `autostart`:

```jsonc
{
  "plugins": [
    { "package": "/absolute/path/to/opencode-discord-status/autostart", "options": {} },
    "/absolute/path/to/opencode-discord-status/gui"
  ]
}
```

No build step is needed: the package ships its Psychoscript GUI plugin in
`gui/plugin/` and its settings RPC server part in `gui/server.ts`. OpenCode
reloads the plugin after the config change. The page includes status, master
switch, **Start with OpenCode**, field switches, private mode, a live preview,
and the config path.

Settings live in the platform config directory:

| Platform | File |
| --- | --- |
| macOS | `~/Library/Application Support/opencode-discord-status/config.json` |
| Linux | `$XDG_CONFIG_HOME/opencode-discord-status/config.json` (or `~/.config/...`) |
| Windows | `%APPDATA%\opencode-discord-status\config.json` |

The daemon writes `status.json` beside it. Both are written atomically with mode
`0600`. The daemon reloads the config on its next poll, so toggles apply live
without restarting OpenCode or the watcher. Turning presence off clears the
Discord card immediately but leaves the daemon running so turning it back on
needs no restart. Private mode hides the project from the card and the preview.

The choice persists across restarts. If presence was off when OpenCode closed,
the autostart plugin starts the daemon disabled and it does not connect to
Discord; if presence was on, the daemon connects and publishes as soon as it
starts.

**Start with OpenCode** is a separate, persisted setting. Turning it off stops
the supervised daemon; turning it on starts it immediately. If it is off when
OpenCode launches, no daemon starts until you turn it back on or run the binary
manually.

See [gui/README.md](gui/README.md) for development and the full field list.

See [SETUP.md](SETUP.md) for the LaunchAgent.

## What it reads

`~/.local/share/opencode/opencode.db` (SQLite), from the V2 tables:

| Table | Supplies |
| --- | --- |
| `session_v2` | directory, model, agent, cost, tokens, last update |
| `session_message` | the last assistant message: `time.completed` and `finish` |

Busy and idle:

- no `time.completed` and no `finish` → streaming, **busy**
- `finish: "tool-calls"` → waiting on tools, **busy**
- any other `finish` → **idle**
- no writes for `--idle-after` (default 15 minutes) → **idle**

When several sessions are open, a busy session beats an idle one, then the most
recently written wins. The session already on the card is kept unless another is
clearly newer (10 seconds), so the card does not flicker between two active
projects.

## Flags

| Flag | Default | Description |
| --- | --- | --- |
| `--client-id` | shared app ID | Override with your own Discord Application ID (or `DISCORD_CLIENT_ID`). |
| `--db` | `~/.local/share/opencode/opencode.db` | OpenCode database (`OPENCODE_DB`, then `XDG_DATA_HOME`). |
| `--interval` | `2s` | Poll interval. |
| `--idle-after` | `15m` | Treat a session with no writes for this long as idle. |
| `--exit-when-closed` | `false` | Clear and exit when OpenCode is not running. |
| `--debug` | `false` | Log each published card. |
| `--doctor` | `false` | Set a test card for 8 seconds, then clear it. |
| `--once` | `false` | Print the current card and exit. |

## How it works

- A Go daemon reads the SQLite database with `modernc.org/sqlite` (pure Go, no cgo).
- The last assistant message decides busy/idle; the session row supplies model,
  agent, tokens, and cost.
- A small Discord IPC client performs the `v: 1` handshake and sends
  `SET_ACTIVITY` over the local socket. It reconnects when Discord restarts,
  answers PINGs, and surfaces Discord's errors instead of dropping them.
- Token/cost churn is throttled to one update every four seconds; busy/idle and
  project changes go immediately.
- No plugin entry and no OpenCode restart are needed.

## Development

Requires Go 1.26+.

```sh
go test ./...
go vet ./...
go build -trimpath -o bin/opencode-discord-status .
```

`scripts/build.sh` cross-compiles darwin, linux, and windows binaries into
`bin/`.

## License

MIT. The Discord IPC client in `discord/` is adapted from
[cc-discord-presence](https://github.com/tsanva/cc-discord-presence); see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
