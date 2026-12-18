import Module, { createRequire } from "node:module"
import { describe, expect, it, vi } from "vitest"

function makeUi() {
  return new Proxy(
    {},
    {
      get(_target, type) {
        return (...args: any[]) => {
          if (type === "text") {
            return { type: "text", content: args[0], props: args[1] || {}, children: [] }
          }
          let props = {}
          let children = []
          for (const arg of args) {
            if (Array.isArray(arg)) children = arg.filter(Boolean)
            else if (arg && typeof arg === "object") {
              if (typeof arg.type === "string") children.push(arg)
              else props = arg
            }
          }
          return { type: String(type), props, children }
        }
      },
    },
  )
}

const activeUi = makeUi()
const originalLoad = (Module as any)._load
;(Module as any)._load = function (request: string, ...rest: any[]) {
  if (request === "@opencode/ui") return activeUi
  return originalLoad.call(this, request, ...rest)
}
const require = createRequire(import.meta.url)
const { createSettingsPage } = require("../plugin/settings-page.js") as any
const { DEFAULT_CONFIG } = require("../plugin/preview.js") as any

const NOW = 1_800_000_000_000

function findNodes(node: any, predicate: (node: any) => boolean, out: any[] = []): any[] {
  if (!node || typeof node !== "object") return out
  if (predicate(node)) out.push(node)
  for (const child of node.children || []) findNodes(child, predicate, out)
  return out
}

function badgeFor(node: any, key: string) {
  const badges = findNodes(node, (n) => n.type === "badge" && n.props.key === key)
  return badges[0]
}

function makeState(snapshot: any, extra: Record<string, unknown> = {}) {
  return {
    snapshot: () => snapshot,
    error: () => undefined,
    loading: () => false,
    saving: () => false,
    refresh: vi.fn(async () => {}),
    update: vi.fn(async () => {}),
    ...extra,
  }
}

function makeStatus(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    pid: 42,
    daemonVersion: "1.1.0",
    enabled: true,
    discordConnected: true,
    source: "opencode database",
    project: "opencode-discord-status",
    model: "DeepSeek V4.1 Flash",
    tokens: 1234,
    costUSD: 0.04,
    startedAt: new Date(NOW - 90_000).toISOString(),
    busy: true,
    updatedAt: new Date(NOW - 1_000).toISOString(),
    ...overrides,
  }
}

function renderSettings(snapshot: any) {
  const ctx = {
    GetService: (name: string) => (name === "System" ? { Now: () => NOW } : undefined),
    Disposing: { Connect: () => ({ Disconnect: () => {} }) },
  }
  const changed = { Fire: vi.fn(), Version: () => 1 }
  const page = createSettingsPage(ctx, makeState(snapshot), changed)
  return page.render()
}

function snapshot(configOverrides: Record<string, unknown> = {}, status: any = makeStatus()) {
  return {
    configPath: "/tmp/opencode-discord-status/config.json",
    config: { ...DEFAULT_CONFIG, ...configOverrides },
    status,
  }
}

describe("Discord Presence settings page badges", () => {
  it("shows a connected status badge with the new success variant", () => {
    const node = renderSettings(snapshot())
    const status = badgeFor(node, "ods-status-badge")
    expect(status?.props).toMatchObject({
      text: "Connected",
      variant: "success",
      icon: "check",
    })
    expect(badgeFor(node, "ods-preview-sample-badge")).toBeUndefined()
    expect(badgeFor(node, "ods-preview-off-badge")).toBeUndefined()
  })

  it("shows warning and subtle badges when disabled", () => {
    const node = renderSettings(snapshot({ enabled: false }))
    expect(badgeFor(node, "ods-status-badge")?.props).toMatchObject({
      text: "Disabled",
      variant: "subtle",
    })
    expect(badgeFor(node, "ods-preview-off-badge")?.props).toMatchObject({
      text: "Presence is off",
      variant: "warning",
    })
  })

  it("marks reconnecting, stale, and offline states", () => {
    const reconnecting = renderSettings(
      snapshot({}, makeStatus({ discordConnected: false })),
    )
    expect(badgeFor(reconnecting, "ods-status-badge")?.props).toMatchObject({
      text: "Reconnecting",
      variant: "warning",
      icon: "clock",
    })

    const stale = renderSettings(
      snapshot({}, makeStatus({ updatedAt: new Date(NOW - 60_000).toISOString() })),
    )
    expect(badgeFor(stale, "ods-status-badge")?.props).toMatchObject({
      text: "Stale",
      variant: "warning",
      icon: "clock",
    })
    expect(badgeFor(stale, "ods-preview-sample-badge")?.props).toMatchObject({
      text: "Sample",
      variant: "subtle",
      icon: "flask",
    })

    const offline = renderSettings(snapshot({}, null))
    expect(badgeFor(offline, "ods-status-badge")?.props).toMatchObject({
      text: "Offline",
      variant: "neutral",
    })
    expect(badgeFor(offline, "ods-preview-sample-badge")?.props).toMatchObject({
      text: "Sample",
      variant: "subtle",
    })
  })
})
