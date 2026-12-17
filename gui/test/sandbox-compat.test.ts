import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), "../plugin")
const forbidden = /\bIntl\b|\.toLocale(?:String|DateString|TimeString|UpperCase|LowerCase)\s*\(|\.localeCompare\s*\(/

describe("GUI sandbox compatibility", () => {
  it("avoids Intl and locale-dependent methods the Psychoscript sandbox does not provide", () => {
    const offenders: string[] = []
    for (const name of readdirSync(pluginDir).filter((file) => file.endsWith(".js"))) {
      const lines = readFileSync(join(pluginDir, name), "utf8").split("\n")
      lines.forEach((line, index) => {
        const trimmed = line.trim()
        if (trimmed.startsWith("//") || trimmed.startsWith("*")) return
        if (forbidden.test(line)) offenders.push(`${name}:${index + 1}: ${trimmed}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
