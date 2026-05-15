import fs from 'node:fs/promises'
import crypto from 'node:crypto'
import path from 'node:path'

const DEFAULT_STATE = {
  schemaVersion: 1,
  jobs: [],
  deployments: [],
  integrationTests: [],
  configBackups: [],
  ownerEnrollments: [],
}

const LIMITS = {
  jobs: 100,
  deployments: 100,
  integrationTests: 100,
  configBackups: 50,
  ownerEnrollments: 100,
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function now() {
  return new Date().toISOString()
}

function defaultState() {
  return clone(DEFAULT_STATE)
}

function limitList(list, limit) {
  return list.slice(0, limit)
}

export function createStateStore(config) {
  const stateDir = config.statePath
  const filePath = path.join(stateDir, 'admin-state.json')
  let writeQueue = Promise.resolve()

  async function read() {
    try {
      const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'))
      return {
        ...defaultState(),
        ...parsed,
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
        deployments: Array.isArray(parsed.deployments) ? parsed.deployments : [],
        integrationTests: Array.isArray(parsed.integrationTests) ? parsed.integrationTests : [],
        configBackups: Array.isArray(parsed.configBackups) ? parsed.configBackups : [],
        ownerEnrollments: Array.isArray(parsed.ownerEnrollments) ? parsed.ownerEnrollments : [],
      }
    } catch (error) {
      if (error.code === 'ENOENT') return defaultState()
      throw error
    }
  }

  async function write(nextState) {
    await fs.mkdir(stateDir, { recursive: true })
    const tempPath = `${filePath}.${process.pid}.tmp`
    await fs.writeFile(tempPath, JSON.stringify(nextState, null, 2), { mode: 0o600 })
    await fs.rename(tempPath, filePath)
    await fs.chmod(filePath, 0o600)
  }

  async function mutate(mutator) {
    writeQueue = writeQueue.then(async () => {
      const state = await read()
      const result = await mutator(state)
      state.jobs = limitList(state.jobs, LIMITS.jobs)
      state.deployments = limitList(state.deployments, LIMITS.deployments)
      state.integrationTests = limitList(state.integrationTests, LIMITS.integrationTests)
      state.configBackups = limitList(state.configBackups, LIMITS.configBackups)
      await write(state)
      return result ?? clone(state)
    })
    return writeQueue
  }

  async function list(key, limit = LIMITS[key] || 100) {
    const state = await read()
    return clone((state[key] || []).slice(0, limit))
  }

  async function append(key, record) {
    return mutate((state) => {
      const entry = {
        id: record.id || crypto.randomUUID(),
        createdAt: record.createdAt || now(),
        ...record,
      }
      state[key].unshift(entry)
      return clone(entry)
    })
  }

  async function updateById(key, id, patch) {
    return mutate((state) => {
      const item = state[key].find((entry) => entry.id === id)
      if (!item) return null
      Object.assign(item, typeof patch === 'function' ? patch(item) : patch)
      return clone(item)
    })
  }

  async function snapshot() {
    return clone(await read())
  }

  return {
    filePath,
    stateDir,
    snapshot,
    listJobs: (limit) => list('jobs', limit),
    appendJob: (record) => append('jobs', record),
    updateJob: (id, patch) => updateById('jobs', id, patch),
    listDeployments: (limit) => list('deployments', limit),
    appendDeployment: (record) => append('deployments', record),
    updateDeployment: (id, patch) => updateById('deployments', id, patch),
    listIntegrationTests: (limit) => list('integrationTests', limit),
    appendIntegrationTest: (record) => append('integrationTests', record),
    listConfigBackups: (limit) => list('configBackups', limit),
    appendConfigBackup: (record) => append('configBackups', record),
    listOwnerEnrollments: (limit) => list('ownerEnrollments', limit),
    appendOwnerEnrollment: (record) => append('ownerEnrollments', record),
    updateOwnerEnrollment: (id, patch) => updateById('ownerEnrollments', id, patch),
  }
}
