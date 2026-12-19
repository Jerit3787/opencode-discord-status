# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- The Discord Presence settings page uses semantic `ui.badge` components: the
  daemon status card shows Connected, Reconnecting, Stale, Offline, or
  Disabled, the preview shows Sample and warning-tone Presence is off badges,
  and notices keep their tone fills.
- Upgraded the GUI plugin to `@opencode/plugin` 2.6.4 and manifest contract
  1.22.

## [1.1.0] - 2026-12-17

### Added

- **OpenCode Desktop settings page** for Discord Presence. Enable/disable the
  card, choose project/model/tokens/cost/elapsed fields, turn on private mode,
  and see a live preview. The page works while the daemon is stopped.
- **Config and status files** under the platform config directory
  (`opencode-discord-status/config.json` and `status.json`), written atomically
  with mode `0600`.
- **Daemon status** includes enabled, Discord connection, project, model,
  tokens, cost, busy state, start time, and daemon version.
- **Live reload**: the daemon watches the config mtime on its poll and applies
  changes without restarting OpenCode or the watcher.
- **Start with OpenCode** switch. Turning autostart off stops the supervised
  daemon; turning it on starts it immediately. The choice persists and the
  autostart plugin re-arms on plugin reload without duplicating the daemon.

### Changed

- Migrated the OpenCode Desktop settings plugin to the OpenCode 2.6 GUI plugin
  API. `gui/plugin/` now holds a Psychoscript CommonJS plugin (`plugin.toml`,
  `init.js`, `state.js`, `settings-page.js`, `preview.js`), and `gui/server.ts`
  provides the settings RPC (`opencode-discord-status-gui`). The prebuilt
  `dist/gui-experimental.cjs` bundle and Vite/Solid build are gone, so no build
  step is needed for the GUI package.
- Estimate the session cost from the signed-in OpenCode Console when OpenCode
  reports zero (flat-rate and subscription plans). The Console's average cost
  per token for the model, including cache reads, is applied to the session and
  shown as `~$2.47`.
- **Disabling presence clears the Discord card immediately** while keeping the
  daemon and its Discord connection alive for an instant re-enable.
- **Private mode hides the project** from both the Discord card and the idle
  state line.
- **The daemon no longer blocks on Discord at startup.** It writes status and
  reloads config even when Discord is closed or presence is disabled.
- `--once` uses the current settings file when present.

## [1.0.1] - 2026-11-14

### Added

- `options.enabled` switch for the `autostart` plugin, so the presence can be
  disabled without removing the plugin entry.

### Changed

- README and SETUP document the temporary disable flow.

## [1.0.0] - 2026-11-06

First release of the Go, database-backed presence daemon.

### Added

- Standalone Go daemon that reads `session_v2` and `session_message` from
  OpenCode's SQLite database.
- Discord IPC client with handshake validation, PING/PONG, nonce-correlated
  `SET_ACTIVITY`, and automatic reconnect.
- Busy/idle detection from the newest assistant message's `time.completed` and
  `finish`.
- Session picker: busy beats idle, then the most recently written session wins,
  with a 10-second incumbent margin to prevent flicker.
- Card text: `Working on: <project>` over
  `<model> | <tokens> tokens | <cost>`. Idle keeps the project visible.
- Stable elapsed timer based on the latest user message rather than the newest
  assistant step.
- `autostart` plugin that starts and stops the watcher with OpenCode.
- Flags: `--client-id`, `--db`, `--interval`, `--idle-after`,
  `--exit-when-closed`, `--doctor`, `--once`, `--debug`.
- Cross-platform builds for macOS, Linux, and Windows.
- CI matrix on Ubuntu, macOS, and Windows, plus the race detector.
- Setup guide, agent skill, one-command prompt, and preview image.

### Changed

- Defaults to the shared Discord application ID; `--client-id` is only an
  override.
- `{tokens}` is input plus output, formatted like `cc-discord-presence`
  (`12.3K`, `$0.0421`).
- Token/cost churn is throttled to one update every four seconds; busy/idle and
  project changes go immediately.

### Fixed

- Fragmented socket frames are read with `io.ReadFull`.
- Handshake failures (CLOSE/ERROR) and timeouts surface instead of looking
  connected.
- Long-lived clients answer PING and drain `SET_ACTIVITY` replies.
- The client reconnects after Discord restarts even when the card text has not
  changed.
- `SET_ACTIVITY` errors are no longer discarded.
- The elapsed timer no longer resets on every assistant step.
- An orphaned `opencode-cli serve --service` no longer keeps the watcher alive.
- Cost and token formatting edge cases (`$0.00`, `$0.01`, `1.0M`).

### Removed

- The TypeScript plugin and Node watcher.
- The SSH relay and state-file bridge.
- The launchd/LaunchAgent requirement.

## [0.1.0] - 2026-10-24

### Added

- Initial TypeScript plugin for OpenCode V2: project, model, tokens, and cost,
  event-driven updates, a shared per-process Discord connection, and a hub that
  elects one card owner across open projects.

[1.1.0]: https://github.com/openplugins-io/opencode-discord-status/releases/tag/v1.1.0
[1.0.1]: https://github.com/openplugins-io/opencode-discord-status/releases/tag/v1.0.1
[1.0.0]: https://github.com/openplugins-io/opencode-discord-status/releases/tag/v1.0.0
[0.1.0]: https://github.com/openplugins-io/opencode-discord-status/commits/main
