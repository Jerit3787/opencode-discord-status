import { mkdtemp, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  configPath,
  DEFAULT_CONFIG,
  mergeConfig,
  parseConfig,
  parseStatus,
  readConfigFile,
  readStatusFile,
  statusPath,
  writeConfigFile,
  type Status,
} from "../config"
import { configSchema, DiscordStatusRpc, emptyInputSchema, snapshotSchema } from "../server"
import serverPlugin from "../server"

const baseStatus: Status = {
  version: 1,
  pid: 123,
  daemonVersion: "1.1.0",
  enabled: true,
  discordConnected: true,
  source: "opencode database",
  project: "opencode-discord-status",
  model: "DeepSeek V4.1 Flash",
  tokens: 12_345,
  costUSD: 0.0421,
  startedAt: "2026-12-17T10:00:00.000Z",
  busy: true,
  updatedAt: "2026-12-17T10:05:00.000Z",
}

describe("parseConfig", () => {
  it("returns defaults for empty or malformed input", () => {
    expect(parseConfig("")).toEqual({ config: DEFAULT_CONFIG })
    expect(parseConfig("{not json").config).toEqual(DEFAULT_CONFIG)
    expect(parseConfig("{not json").error).toBeTruthy()
    expect(parseConfig("[]").config).toEqual(DEFAULT_CONFIG)
    expect(parseConfig("[]").error).toBeTruthy()
  })

  it("keeps valid fields and reports wrong-typed ones", () => {
    const result = parseConfig(
      JSON.stringify({ enabled: false, autostart: false, showCost: false, showModel: "yes" }),
    )
    expect(result.config.enabled).toBe(false)
    expect(result.config.autostart).toBe(false)
    expect(result.config.showCost).toBe(false)
    expect(result.config.showModel).toBe(true)
    expect(result.error).toContain("showModel")
  })

  it("accepts a complete config and ignores unknown fields", () => {
    const result = parseConfig(
      JSON.stringify({ ...DEFAULT_CONFIG, enabled: false, futureField: "ignored" }),
    )
    expect(result).toEqual({ config: { ...DEFAULT_CONFIG, enabled: false } })
  })
})

describe("mergeConfig", () => {
  it("applies a full update and preserves autostart when omitted", () => {
    const current = { ...DEFAULT_CONFIG, autostart: false }
    const { autostart: _autostart, ...olderUpdate } = DEFAULT_CONFIG
    const merged = mergeConfig(current, {
      ...olderUpdate,
      enabled: false,
      showModel: false,
    })
    expect(merged).toEqual({
      ...DEFAULT_CONFIG,
      autostart: false,
      enabled: false,
      showModel: false,
    })
  })

  it("lets the update override autostart and defaults a missing current value to true", () => {
    const { autostart: _autostart, ...currentWithoutAutostart } = DEFAULT_CONFIG
    const { autostart: _inputAutostart, ...updateWithoutAutostart } = DEFAULT_CONFIG
    expect(
      mergeConfig(currentWithoutAutostart, { ...updateWithoutAutostart, enabled: false }).autostart,
    ).toBe(true)
    expect(
      mergeConfig(DEFAULT_CONFIG, { ...updateWithoutAutostart, enabled: false, autostart: false })
        .autostart,
    ).toBe(false)
  })
})

describe("RPC contract", () => {
  it("registers the settings RPC under the plugin id", () => {
    expect(serverPlugin.id).toBe("opencode-discord-status-gui")
    expect(DiscordStatusRpc.id).toBe("opencode-discord-status-gui")
    expect(DiscordStatusRpc.methods.get.input).toEqual(emptyInputSchema)
    expect(DiscordStatusRpc.methods.get.output).toEqual(snapshotSchema)
    expect(DiscordStatusRpc.methods.update.input).toEqual(configSchema)
    expect(DiscordStatusRpc.methods.update.output).toEqual(snapshotSchema)
    expect(DiscordStatusRpc.events).toEqual({})
  })

  it("keeps autostart optional in updates and snapshots", () => {
    expect(configSchema.required).not.toContain("autostart")
    expect(snapshotSchema.required).toEqual(["config", "configPath"])
    expect(snapshotSchema.required).not.toContain("status")
    expect(snapshotSchema.required).not.toContain("configError")
    expect(snapshotSchema.additionalProperties).toBe(false)
    expect(configSchema.additionalProperties).toBe(false)
  })
})

it("round-trips a config atomically with owner-only permissions", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ods-config-"))
  const path = join(dir, "config.json")
  await writeConfigFile(path, { ...DEFAULT_CONFIG, enabled: false })

  const read = await readConfigFile(path)
  expect(read).toEqual({ config: { ...DEFAULT_CONFIG, enabled: false } })

  if (process.platform !== "win32") {
    expect((await stat(path)).mode & 0o777).toBe(0o600)
  }
})

it("returns defaults when the config is missing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ods-config-missing-"))
  expect(await readConfigFile(join(dir, "absent.json"))).toEqual({ config: DEFAULT_CONFIG })
})

it("uses the opencode-discord-status config directory", () => {
  expect(configPath()).toMatch(/opencode-discord-status[\\/]config\.json$/)
  expect(statusPath()).toMatch(/opencode-discord-status[\\/]status\.json$/)
})

describe("status file", () => {
  it("reads a valid status and treats a malformed file as absent", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ods-status-"))
    const path = join(dir, "status.json")
    await writeFile(path, JSON.stringify(baseStatus))
    expect(await readStatusFile(path)).toEqual(baseStatus)

    await writeFile(path, "{not json")
    expect(await readStatusFile(path)).toBeUndefined()
  })

  it("rejects a status with a missing or wrong-typed field", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ods-status-invalid-"))
    const path = join(dir, "status.json")
    await writeFile(path, JSON.stringify({ version: 1, pid: 1 }))
    expect(await readStatusFile(path)).toBeUndefined()

    await writeFile(path, JSON.stringify({ ...baseStatus, tokens: "many" }))
    expect(await readStatusFile(path)).toBeUndefined()

    await writeFile(path, JSON.stringify({ ...baseStatus, version: 2 }))
    expect(await readStatusFile(path)).toBeUndefined()
  })

  it("accepts status without startedAt and rejects a wrong-typed startedAt", () => {
    const { startedAt: _startedAt, ...withoutStartedAt } = baseStatus
    expect(parseStatus(withoutStartedAt)).toEqual(withoutStartedAt)
    expect(parseStatus({ ...baseStatus, startedAt: 123 })).toBeUndefined()
  })
})
