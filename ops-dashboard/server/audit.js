import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const GENESIS_HASH = 'genesis'

function redactString(value) {
  return String(value || '')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+/gi, '$1[redacted]')
    .replace(/(API[_-]?KEY|TOKEN|SECRET|PASSWORD)=\S+/gi, '$1=[redacted]')
    .replace(/(fw_|sk-|sk-ant-)[A-Za-z0-9._-]+/g, '[redacted]')
}

export function redactValue(value) {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return redactString(value).slice(0, 2000)
  if (Array.isArray(value)) return value.map(redactValue)
  if (typeof value === 'object') {
    const next = {}
    for (const [key, item] of Object.entries(value)) {
      if (/token|secret|password|api.?key|private.?key/i.test(key)) {
        next[key] = item ? 'redacted' : item
      } else {
        next[key] = redactValue(item)
      }
    }
    return next
  }
  return value
}

function canonicalEvent(event) {
  const { eventHash, ...payload } = event
  return JSON.stringify(payload)
}

function hashEvent(secret, previousHash, event) {
  return crypto
    .createHmac('sha256', secret || 'local-audit')
    .update(`${previousHash}${canonicalEvent(event)}`)
    .digest('hex')
}

async function readLines(filePath) {
  try {
    const text = await fs.readFile(filePath, 'utf8')
    return text.trim().split('\n').filter(Boolean)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export async function validateAuditChain(filePath, secret) {
  const lines = await readLines(filePath)
  let previousHash = GENESIS_HASH
  const errors = []

  for (let index = 0; index < lines.length; index += 1) {
    let event
    try {
      event = JSON.parse(lines[index])
    } catch (error) {
      errors.push({ line: index + 1, error: 'Invalid JSON' })
      continue
    }

    if (event.previousHash !== previousHash) {
      errors.push({ line: index + 1, error: 'Previous hash mismatch' })
    }

    const expected = hashEvent(secret, event.previousHash || GENESIS_HASH, event)
    if (event.eventHash !== expected) {
      errors.push({ line: index + 1, error: 'Event hash mismatch' })
    }
    previousHash = event.eventHash || previousHash
  }

  return { ok: errors.length === 0, checked: lines.length, errors }
}

export function createAuditStore(config) {
  const dataDir = config.dataDir || config.statePath
  const filePath = path.join(dataDir, 'audit.jsonl')
  let writeQueue = Promise.resolve()

  async function lastHash() {
    const lines = await readLines(filePath)
    if (!lines.length) return GENESIS_HASH
    try {
      return JSON.parse(lines[lines.length - 1]).eventHash || GENESIS_HASH
    } catch {
      return GENESIS_HASH
    }
  }

  async function append(event) {
    writeQueue = writeQueue.then(async () => {
      await fs.mkdir(dataDir, { recursive: true, mode: 0o700 })
      const previousHash = await lastHash()
      const payload = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        previousHash,
        ...redactValue(event),
      }
      payload.eventHash = hashEvent(config.sessionSecret, previousHash, payload)
      await fs.appendFile(filePath, `${JSON.stringify(payload)}\n`, { mode: 0o600 })
      await fs.chmod(filePath, 0o600)
      return payload
    })
    return writeQueue
  }

  async function list(limit = 80) {
    const lines = await readLines(filePath)
    return lines
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter(Boolean)
      .reverse()
  }

  return { append, list, filePath, validate: () => validateAuditChain(filePath, config.sessionSecret) }
}
