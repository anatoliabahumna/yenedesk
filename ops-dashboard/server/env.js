import fs from 'node:fs'
import path from 'node:path'

function stripQuotes(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function loadLocalEnv(cwd = process.cwd()) {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(cwd, filename)
    if (!fs.existsSync(filePath)) continue

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue

      const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed
      const equalsIndex = normalized.indexOf('=')
      if (equalsIndex <= 0) continue

      const key = normalized.slice(0, equalsIndex).trim()
      const value = stripQuotes(normalized.slice(equalsIndex + 1))
      if (/^[A-Z0-9_]+$/.test(key) && process.env[key] === undefined) {
        process.env[key] = value
      }
    }
  }
}
