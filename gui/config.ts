import { readFile, mkdir, rename, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

export interface Config {
  version: 1
  enabled: boolean
  // Optional so an older window can still read a snapshot from a newer server.
  autostart?: boolean
  showProject: boolean
  showModel: boolean
  showTokens: boolean
  showCost: boolean
  showElapsed: boolean
  privateMode: boolean
}

export type ConfigUpdate = Config

export interface Status {
  version: 1
  pid: number
  daemonVersion: string
  enabled: boolean
  discordConnected: boolean
  source: string
  project: string
  model: string
  tokens: number
  costUSD: number
  startedAt?: string
  busy: boolean
  updatedAt: string
}

export interface Snapshot {
  config: Config
  status?: Status
  configPath: string
  configError?: string
}

export const DEFAULT_CONFIG: Config & { autostart: boolean } = {
  version: 1,
  enabled: true,
  autostart: true,
  showProject: true,
  showModel: true,
  showTokens: true,
  showCost: true,
  showElapsed: true,
  privateMode: false,
}

const BOOLEAN_FIELDS = [
  "enabled",
  "autostart",
  "showProject",
  "showModel",
  "showTokens",
  "showCost",
  "showElapsed",
  "privateMode",
] as const

export type ParsedConfig = { config: Config; error?: string }

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** Parses a config tolerantly: valid fields apply, invalid ones keep defaults. */
export function parseConfig(text: string): ParsedConfig {
  const config: Config = { ...DEFAULT_CONFIG }
  if (text.trim() === "") return { config }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    return { config, error: `Invalid JSON: ${messageOf(cause)}` }
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { config, error: "Config must be a JSON object" }
  }

  const fields = parsed as Record<string, unknown>
  const invalid: string[] = []

  if ("version" in fields) {
    if (fields.version === 1) config.version = 1
    else invalid.push("version")
  }

  for (const key of BOOLEAN_FIELDS) {
    if (!(key in fields)) continue
    const value = fields[key]
    if (typeof value === "boolean") config[key] = value
    else invalid.push(key)
  }

  return invalid.length > 0
    ? { config, error: `Invalid config fields: ${invalid.join(", ")}` }
    : { config }
}

/** Merges a full update over the current config, preserving autostart when omitted. */
export function mergeConfig(current: Config, input: ConfigUpdate): Config {
  return {
    version: 1,
    enabled: input.enabled,
    autostart: input.autostart ?? current.autostart ?? true,
    showProject: input.showProject,
    showModel: input.showModel,
    showTokens: input.showTokens,
    showCost: input.showCost,
    showElapsed: input.showElapsed,
    privateMode: input.privateMode,
  }
}

/** Mirrors os.UserConfigDir()/opencode-discord-status in the Go daemon. */
function configDir(): string {
  if (process.platform === "win32") {
    const base = process.env.APPDATA || join(homedir(), "AppData", "Roaming")
    return join(base, "opencode-discord-status")
  }
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "opencode-discord-status")
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode-discord-status")
}

export function configPath(): string {
  return join(configDir(), "config.json")
}

export function statusPath(): string {
  return join(configDir(), "status.json")
}

/** Reads the config; a missing file is the defaults, not an error. */
export async function readConfigFile(path: string): Promise<ParsedConfig> {
  try {
    return parseConfig(await readFile(path, "utf8"))
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") {
      return { config: { ...DEFAULT_CONFIG } }
    }
    return { config: { ...DEFAULT_CONFIG }, error: messageOf(cause) }
  }
}

/** Writes the config atomically with owner-only permissions. */
export async function writeConfigFile(path: string, config: Config): Promise<void> {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })

  const temp = `${path}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(temp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
    await rename(temp, path)
  } catch (cause) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw cause
  }
}

/** Validates the daemon's status file shape. */
export function parseStatus(value: unknown): Status | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  const fields = value as Record<string, unknown>

  if (fields.version !== 1) return undefined
  if (typeof fields.pid !== "number" || !Number.isFinite(fields.pid)) return undefined
  if (typeof fields.daemonVersion !== "string") return undefined
  if (typeof fields.enabled !== "boolean") return undefined
  if (typeof fields.discordConnected !== "boolean") return undefined
  if (typeof fields.source !== "string") return undefined
  if (typeof fields.project !== "string") return undefined
  if (typeof fields.model !== "string") return undefined
  if (typeof fields.tokens !== "number" || !Number.isFinite(fields.tokens)) return undefined
  if (typeof fields.costUSD !== "number" || !Number.isFinite(fields.costUSD)) return undefined
  if (fields.startedAt !== undefined && typeof fields.startedAt !== "string") return undefined
  if (typeof fields.busy !== "boolean") return undefined
  if (typeof fields.updatedAt !== "string") return undefined

  const status: Status = {
    version: 1,
    pid: fields.pid,
    daemonVersion: fields.daemonVersion,
    enabled: fields.enabled,
    discordConnected: fields.discordConnected,
    source: fields.source,
    project: fields.project,
    model: fields.model,
    tokens: fields.tokens,
    costUSD: fields.costUSD,
    busy: fields.busy,
    updatedAt: fields.updatedAt,
  }
  if (fields.startedAt !== undefined) status.startedAt = fields.startedAt
  return status
}

/** Reads the daemon status; a missing or malformed file is absent. */
export async function readStatusFile(path: string): Promise<Status | undefined> {
  try {
    return parseStatus(JSON.parse(await readFile(path, "utf8")))
  } catch {
    return undefined
  }
}
