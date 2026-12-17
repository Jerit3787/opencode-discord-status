import { Plugin } from "@opencode/plugin"
import { Rpc } from "@opencode/plugin/rpc"
import {
  configPath,
  mergeConfig,
  readConfigFile,
  readStatusFile,
  statusPath,
  writeConfigFile,
  type ConfigUpdate,
  type Snapshot,
} from "./config"

const configProperties = {
  version: { type: "number", enum: [1] },
  enabled: { type: "boolean" },
  autostart: { type: "boolean" },
  showProject: { type: "boolean" },
  showModel: { type: "boolean" },
  showTokens: { type: "boolean" },
  showCost: { type: "boolean" },
  showElapsed: { type: "boolean" },
  privateMode: { type: "boolean" },
} as const

export const configSchema = {
  type: "object",
  properties: configProperties,
  required: [
    "version",
    "enabled",
    "showProject",
    "showModel",
    "showTokens",
    "showCost",
    "showElapsed",
    "privateMode",
  ],
  additionalProperties: false,
} as const

export const emptyInputSchema = {
  type: "object",
  additionalProperties: false,
} as const

export const statusSchema = {
  type: "object",
  properties: {
    version: { type: "number", enum: [1] },
    pid: { type: "number" },
    daemonVersion: { type: "string" },
    enabled: { type: "boolean" },
    discordConnected: { type: "boolean" },
    source: { type: "string" },
    project: { type: "string" },
    model: { type: "string" },
    tokens: { type: "number" },
    costUSD: { type: "number" },
    startedAt: { type: "string" },
    busy: { type: "boolean" },
    updatedAt: { type: "string" },
  },
  required: [
    "version",
    "pid",
    "daemonVersion",
    "enabled",
    "discordConnected",
    "source",
    "project",
    "model",
    "tokens",
    "costUSD",
    "busy",
    "updatedAt",
  ],
  additionalProperties: false,
} as const

export const snapshotSchema = {
  type: "object",
  properties: {
    config: configSchema,
    status: statusSchema,
    configPath: { type: "string" },
    configError: { type: "string" },
  },
  required: ["config", "configPath"],
  additionalProperties: false,
} as const

export const DiscordStatusRpc = Rpc.define({
  id: "opencode-discord-status-gui",
  methods: {
    get: {
      input: emptyInputSchema,
      output: snapshotSchema,
    },
    update: {
      input: configSchema,
      output: snapshotSchema,
    },
  },
  events: {},
})

let lastConfigError: string | undefined

async function snapshot(): Promise<Snapshot> {
  const path = configPath()
  const { config, error } = await readConfigFile(path)

  if (error) {
    if (error !== lastConfigError) {
      console.warn("opencode-discord-status config problem", { error })
      lastConfigError = error
    }
  } else {
    lastConfigError = undefined
  }

  const status = await readStatusFile(statusPath())
  return {
    config,
    ...(status !== undefined ? { status } : {}),
    configPath: path,
    ...(error ? { configError: error } : {}),
  }
}

async function updateSettings(input: ConfigUpdate): Promise<Snapshot> {
  try {
    const path = configPath()
    const { config: current } = await readConfigFile(path)
    const config = mergeConfig(current, input)
    await writeConfigFile(path, config)
  } catch (cause) {
    console.error("opencode-discord-status config write failed", { error: String(cause) })
    throw cause
  }
  return snapshot()
}

export default Plugin.define({
  id: "opencode-discord-status-gui",
  async setup(ctx) {
    await ctx.rpc.register(DiscordStatusRpc, {
      get: async () => snapshot(),
      update: async (input) => updateSettings(input as ConfigUpdate),
    })
  },
})
