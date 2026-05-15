import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import path from 'node:path'

const OUTPUT_LIMIT = 16_000

export const SERVICE_DEFINITIONS = [
  {
    id: 'backend-api',
    name: 'Backend API',
    description: 'Express + SQLite API on port 3010',
    cwd: 'backend',
    command: 'npm',
    args: ['run', 'dev'],
    url: 'http://127.0.0.1:3010/api/health',
    riskLevel: 'low',
    confirmationRequired: false,
  },
  {
    id: 'web-frontend',
    name: 'Web Frontend',
    description: 'Vite React client on port 5173',
    cwd: 'frontend',
    command: 'npm',
    args: ['run', 'dev', '--', '--host', '127.0.0.1'],
    url: 'http://127.0.0.1:5173',
    riskLevel: 'low',
    confirmationRequired: false,
  },
  {
    id: 'restart-backend-systemd',
    name: 'Restart backend systemd unit',
    description: 'Restarts the configured backend service through systemd.',
    cwd: '',
    command: 'systemctl',
    args: ['restart'],
    oneShot: true,
    riskLevel: 'high',
    confirmationRequired: true,
  },
]

export const JOB_DEFINITIONS = [
  {
    id: 'backend-tests',
    name: 'Backend tests',
    description: 'Runs the backend node:test suite.',
    cwd: 'backend',
    command: 'npm',
    args: ['test'],
    timeoutMs: 120_000,
    riskLevel: 'low',
    confirmationRequired: false,
  },
  {
    id: 'frontend-tests',
    name: 'Frontend tests',
    description: 'Runs the frontend Vitest suite.',
    cwd: 'frontend',
    command: 'npm',
    args: ['test'],
    timeoutMs: 120_000,
    riskLevel: 'low',
    confirmationRequired: false,
  },
  {
    id: 'frontend-build',
    name: 'Frontend build',
    description: 'Builds the production frontend bundle.',
    cwd: 'frontend',
    command: 'npm',
    args: ['run', 'build'],
    timeoutMs: 180_000,
    riskLevel: 'low',
    confirmationRequired: false,
  },
  {
    id: 'root-ci',
    name: 'Root CI',
    description: 'Runs the root YeneDesk ci script.',
    cwd: '',
    command: 'npm',
    args: ['run', 'ci'],
    timeoutMs: 300_000,
    riskLevel: 'medium',
    confirmationRequired: false,
  },
]

function trimOutput(output) {
  if (output.length <= OUTPUT_LIMIT) return output
  return output.slice(output.length - OUTPUT_LIMIT)
}

export function resolveCwd(repoRoot, relativeCwd) {
  const root = path.resolve(repoRoot)
  const raw = String(relativeCwd || '')
  if (raw.split(/[\\/]+/).includes('..')) {
    throw new Error('Action working directory escaped the repo root.')
  }
  const cwd = path.resolve(root, raw)
  if (cwd !== root && !cwd.startsWith(`${root}${path.sep}`)) {
    throw new Error('Action working directory escaped the repo root.')
  }
  return cwd
}

function childEnvironment() {
  return {
    ...process.env,
    FORCE_COLOR: '0',
    CI: '1',
  }
}

function safeServiceName(value) {
  const serviceName = String(value || '').trim()
  if (!/^[A-Za-z0-9_.@:-]+$/.test(serviceName)) {
    throw new Error('YENEDESK_ADMIN_BACKEND_SERVICE contains unsupported characters.')
  }
  return serviceName
}

function commandArgs(definition, config) {
  if (definition.id === 'restart-backend-systemd') {
    return ['restart', safeServiceName(config.backendService)]
  }
  return definition.args
}

function runSpawn(definition, config, options = {}) {
  const cwd = resolveCwd(config.repoRoot || config.activeRepoPath || config.workspacePath, definition.cwd)
  const child = spawn(definition.command, commandArgs(definition, config), {
    cwd,
    shell: false,
    env: childEnvironment(),
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let output = ''
  const append = (chunk) => {
    output = trimOutput(output + chunk.toString('utf8'))
  }

  child.stdout.on('data', append)
  child.stderr.on('data', append)

  return { child, getOutput: () => output, timeoutMs: options.timeoutMs }
}

export function createActionManager(config, options = {}) {
  const stateStore = options.stateStore || null
  const audit = options.audit || null
  const services = new Map()
  const memoryJobs = []

  function listServices() {
    return SERVICE_DEFINITIONS.map((definition) => {
      const running = services.get(definition.id)
      return {
        ...definition,
        status: running ? 'running' : 'stopped',
        pid: running?.child.pid || null,
        output: running?.getOutput() || '',
        startedAt: running?.startedAt || null,
      }
    })
  }

  function startService(id) {
    const definition = SERVICE_DEFINITIONS.find((service) => service.id === id)
    if (!definition) return { status: 404, body: { error: 'Unknown service action' } }
    if (definition.oneShot) return runOneShotService(definition)
    if (services.has(id)) return { status: 409, body: { error: 'Service is already running' } }

    const startedAt = new Date().toISOString()
    let running
    try {
      running = runSpawn(definition, config)
    } catch (error) {
      return { status: 400, body: { error: error.message } }
    }
    services.set(id, { ...running, startedAt })
    running.child.once('exit', (code, signal) => {
      services.delete(id)
      const record = {
        id: crypto.randomUUID(),
        actionId: id,
        name: definition.name,
        type: 'service',
        status: code === 0 ? 'completed' : 'stopped',
        exitCode: code,
        signal,
        startedAt,
        finishedAt: new Date().toISOString(),
        output: running.getOutput(),
      }
      memoryJobs.unshift(record)
      memoryJobs.splice(25)
      stateStore?.appendJob(record).catch(() => {})
    })

    return { status: 202, body: { ok: true, service: id, startedAt } }
  }

  function stopService(id) {
    const running = services.get(id)
    if (!running) return { status: 404, body: { error: 'Service is not running' } }
    running.child.kill('SIGTERM')
    services.delete(id)
    return { status: 202, body: { ok: true, service: id } }
  }

  function runJob(id) {
    const definition = JOB_DEFINITIONS.find((job) => job.id === id)
    if (!definition) return { status: 404, body: { error: 'Unknown job action' } }

    const job = {
      id: crypto.randomUUID(),
      actionId: id,
      name: definition.name,
      type: 'job',
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      exitCode: null,
      signal: null,
      output: '',
    }
    memoryJobs.unshift(job)
    memoryJobs.splice(25)
    stateStore?.appendJob(job).catch(() => {})

    let running
    try {
      running = runSpawn(definition, config, { timeoutMs: definition.timeoutMs })
    } catch (error) {
      job.status = 'failed'
      job.finishedAt = new Date().toISOString()
      job.output = error.message
      stateStore?.updateJob(job.id, job).catch(() => {})
      return { status: 400, body: { error: error.message } }
    }
    const timer = setTimeout(() => {
      job.status = 'timed_out'
      running.child.kill('SIGTERM')
    }, definition.timeoutMs)

    running.child.once('exit', (code, signal) => {
      clearTimeout(timer)
      job.output = running.getOutput()
      job.exitCode = code
      job.signal = signal
      job.finishedAt = new Date().toISOString()
      if (job.status !== 'timed_out') {
        job.status = code === 0 ? 'passed' : 'failed'
      }
      stateStore?.updateJob(job.id, job).catch(() => {})
    })

    return { status: 202, body: { ok: true, job } }
  }

  async function listJobs() {
    if (!stateStore) return memoryJobs.map((job) => ({ ...job }))
    const persisted = await stateStore.listJobs(25)
    const runningById = new Map(memoryJobs.filter((job) => job.status === 'running').map((job) => [job.id, job]))
    return persisted.map((job) => runningById.get(job.id) || job)
  }

  function listJobsSync() {
    return memoryJobs.map((job) => ({ ...job }))
  }

  function runOneShotService(definition) {
    const jobId = crypto.randomUUID()
    const startedAt = new Date().toISOString()
    let running
    try {
      running = runSpawn(definition, config, { timeoutMs: 30_000 })
    } catch (error) {
      return { status: 400, body: { error: error.message } }
    }
    const record = {
      id: jobId,
      actionId: definition.id,
      name: definition.name,
      type: 'service-action',
      status: 'running',
      startedAt,
      finishedAt: null,
      exitCode: null,
      signal: null,
      output: '',
    }
    memoryJobs.unshift(record)
    memoryJobs.splice(25)
    stateStore?.appendJob(record).catch(() => {})

    const timer = setTimeout(() => {
      record.status = 'timed_out'
      running.child.kill('SIGTERM')
    }, 30_000)

    running.child.once('exit', (code, signal) => {
      clearTimeout(timer)
      record.output = running.getOutput()
      record.exitCode = code
      record.signal = signal
      record.finishedAt = new Date().toISOString()
      if (record.status !== 'timed_out') record.status = code === 0 ? 'passed' : 'failed'
      stateStore?.updateJob(record.id, record).catch(() => {})
    })

    return { status: 202, body: { ok: true, service: definition.id, job: record } }
  }

  function shutdown() {
    for (const running of services.values()) {
      running.child.kill('SIGTERM')
    }
    services.clear()
  }

  return {
    listServices,
    startService,
    stopService,
    runJob,
    listJobs,
    listJobsSync,
    shutdown,
  }
}
