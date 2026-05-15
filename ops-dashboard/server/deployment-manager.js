import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const DEFAULT_VPS_ROOT = '/opt/yenedesk'
const DEFAULT_BACKEND_URL = 'http://127.0.0.1:3010'
const DEFAULT_FRONTEND_URL = 'http://127.0.0.1:5173'
export const COMPOSE_CANDIDATES = ['docker-compose.yml', 'compose.yaml', 'compose.yml', 'docker-compose.yaml']

async function exists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function readText(filePath) {
  try {
    return (await fs.readFile(filePath, 'utf8')).trim()
  } catch {
    return ''
  }
}

export async function detectComposePath(repoRoot) {
  for (const name of COMPOSE_CANDIDATES) {
    const candidate = path.join(repoRoot, name)
    if (await exists(candidate)) return { path: candidate, name }
  }
  return { path: null, name: null }
}

async function execSafe(command, args, options = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      timeout: options.timeout || 4000,
      maxBuffer: options.maxBuffer || 256 * 1024,
      cwd: options.cwd,
      env: options.env,
    })
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() }
  } catch (error) {
    return {
      ok: false,
      stdout: String(error.stdout || '').trim(),
      stderr: String(error.stderr || error.message || '').trim(),
      detail: error.message,
    }
  }
}

async function fetchCheck(id, label, url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeout || 2500)
  try {
    const response = await fetch(url, { signal: controller.signal, headers: options.headers })
    let body = null
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      body = await response.json().catch(() => null)
    }
    return {
      id,
      label,
      url,
      status: response.ok ? 'ok' : 'error',
      httpStatus: response.status,
      detail: response.ok ? 'Reachable' : `HTTP ${response.status}`,
      body,
    }
  } catch (error) {
    return {
      id,
      label,
      url,
      status: 'offline',
      httpStatus: null,
      detail: error.name === 'AbortError' ? 'Timed out' : 'Not reachable',
      body: null,
    }
  } finally {
    clearTimeout(timer)
  }
}

async function getLocalSource(config) {
  const repoPath = config.activeRepoPath
  const [commit, shortCommit, branch, status] = await Promise.all([
    execSafe('git', ['-C', repoPath, 'rev-parse', 'HEAD']),
    execSafe('git', ['-C', repoPath, 'rev-parse', '--short=12', 'HEAD']),
    execSafe('git', ['-C', repoPath, 'branch', '--show-current']),
    execSafe('git', ['-C', repoPath, 'status', '--porcelain=v1']),
  ])

  return {
    available: commit.ok,
    path: repoPath,
    commit: commit.ok ? commit.stdout : null,
    shortCommit: shortCommit.ok ? shortCommit.stdout : null,
    branch: branch.ok ? branch.stdout || 'detached' : null,
    clean: status.ok ? status.stdout.length === 0 : null,
    changedFiles: status.ok && status.stdout ? status.stdout.split(/\r?\n/).filter(Boolean).length : 0,
    detail: commit.ok ? (status.stdout ? 'Working tree has changes' : 'Working tree clean') : commit.stderr || commit.detail,
  }
}

async function getLocalRuntime(config = {}) {
  const backendUrl = config.backendUrl || process.env.YENEDESK_BACKEND_URL || DEFAULT_BACKEND_URL
  const frontendUrl = config.frontendUrl || process.env.YENEDESK_FRONTEND_URL || DEFAULT_FRONTEND_URL
  const checks = await Promise.all([
    fetchCheck('backend-health', 'Backend health', `${backendUrl}/api/health`),
    fetchCheck('backend-ready', 'Backend readiness', `${backendUrl}/api/ready`),
    fetchCheck('frontend', 'Frontend UI', frontendUrl),
  ])
  const hasError = checks.some((check) => check.status !== 'ok')
  return {
    id: 'local',
    label: 'Local',
    status: hasError ? 'degraded' : 'ok',
    capabilities: ['start', 'stop', 'restart-backend', 'preflight', 'health'],
    checks,
  }
}

export async function getDockerRuntime(config) {
  const detectedCompose = await detectComposePath(config.activeRepoPath)
  const dockerfileBackend = path.join(config.activeRepoPath, 'Dockerfile.backend')
  const dockerfileFrontend = path.join(config.activeRepoPath, 'Dockerfile.frontend')
  const composeExists = Boolean(detectedCompose.path)
  const docker = await execSafe('docker', ['--version'])
  const compose = await execSafe('docker', ['compose', 'version'])

  return {
    id: 'docker',
    label: 'Docker',
    status: docker.ok && compose.ok && composeExists ? 'ready' : 'missing_setup',
    capabilities: composeExists ? ['validate', 'dry-run', 'build', 'up', 'stop', 'logs'] : [],
    dockerAvailable: docker.ok,
    composeAvailable: compose.ok,
    composePath: detectedCompose.path,
    composeName: detectedCompose.name,
    composeExists,
    composeCandidates: COMPOSE_CANDIDATES,
    dockerfiles: {
      backend: await exists(dockerfileBackend),
      frontend: await exists(dockerfileFrontend),
    },
    detail: composeExists ? `${detectedCompose.name} detected` : `No compose file found. Searched: ${COMPOSE_CANDIDATES.join(', ')}`,
  }
}

async function getVpsRuntime(config = {}) {
  const appRoot = process.env.YENEDESK_VPS_APP_ROOT || DEFAULT_VPS_ROOT
  const stateDir = config.releaseStateDir || path.join(appRoot, 'shared', 'release-state')
  const currentFile = path.join(stateDir, 'current')
  const previousFile = path.join(stateDir, 'previous')
  const currentLink = path.join(appRoot, 'current')
  const releaseStateAvailable = await exists(stateDir)
  const available = (await exists(appRoot)) || releaseStateAvailable
  const current = await readText(currentFile)
  const previous = await readText(previousFile)
  let activeTarget = ''
  if (await exists(currentLink)) {
    activeTarget = (await execSafe('readlink', ['-f', currentLink])).stdout || ''
  }

  return {
    id: 'vps',
    label: 'VPS',
    status: available && current ? 'ready' : 'not_connected',
    appRoot,
    currentRelease: current || null,
    previousRelease: previous || null,
    activeTarget: activeTarget || null,
    releaseStatePath: stateDir,
    capabilities: available ? ['status', 'health', 'rollback-readiness'] : ['github-dispatch'],
    detail: available ? 'VPS release state is readable on this host' : 'VPS filesystem is not mounted on this machine',
  }
}

async function runLocalPreflight(config) {
  const source = await getLocalSource(config)
  const runtime = await getLocalRuntime(config)
  return {
    adapter: 'local',
    status: source.available && runtime.status !== 'degraded' ? 'passed' : 'warning',
    checks: [
      {
        id: 'source',
        label: 'Source checkout',
        status: source.available ? 'ok' : 'error',
        detail: source.detail,
      },
      ...runtime.checks,
    ],
  }
}

async function runDockerPreflight(config) {
  const docker = await getDockerRuntime(config)
  const configCheck = docker.composeExists
    ? await execSafe('docker', ['compose', '-f', docker.composePath, 'config'], { cwd: config.activeRepoPath, timeout: 10_000 })
    : { ok: false, stderr: `Compose file is missing. Searched: ${COMPOSE_CANDIDATES.join(', ')}` }
  return {
    adapter: 'docker',
    status: docker.status === 'ready' && configCheck.ok ? 'passed' : 'failed',
    checks: [
      { id: 'docker', label: 'Docker CLI', status: docker.dockerAvailable ? 'ok' : 'error', detail: docker.dockerAvailable ? 'Available' : 'Missing' },
      { id: 'compose', label: 'Docker Compose', status: docker.composeAvailable ? 'ok' : 'error', detail: docker.composeAvailable ? 'Available' : 'Missing' },
      { id: 'compose-config', label: 'Compose config', status: configCheck.ok ? 'ok' : 'error', detail: configCheck.ok ? 'Valid' : configCheck.stderr },
    ],
  }
}

async function deployLocal(config, stateStore) {
  const source = await getLocalSource(config)
  const deployment = await createDeploymentRecord(stateStore, {
    environment: 'local',
    adapter: 'local',
    commit: source.commit,
    rollbackNotes: 'Local deploy records source/runtime readiness only. It does not mutate git history.',
  })
  const preflight = await runLocalPreflight(config)
  return finishDeployment(stateStore, deployment.id, {
    status: preflight.status === 'failed' ? 'failed' : 'passed',
    healthAfterDeploy: preflight,
    logs: 'Local deployment check completed. Use service controls to start or restart local YeneDesk.',
  })
}

async function deployDocker(config, stateStore) {
  const source = await getLocalSource(config)
  const deployment = await createDeploymentRecord(stateStore, {
    environment: 'docker',
    adapter: 'docker-compose',
    commit: source.commit,
    rollbackNotes: 'Docker deploy updates the compose stack. Database volume restore is a separate recovery action.',
  })
  const docker = await getDockerRuntime(config)
  if (!docker.composeExists) {
    return finishDeployment(stateStore, deployment.id, {
      status: 'failed',
      logs: `Compose file is missing. Searched: ${COMPOSE_CANDIDATES.join(', ')}.`,
    })
  }

  const validate = await execSafe('docker', ['compose', '-f', docker.composePath, 'config'], {
    cwd: config.activeRepoPath,
    timeout: 10_000,
  })
  if (!validate.ok) {
    return finishDeployment(stateStore, deployment.id, {
      status: 'failed',
      logs: validate.stderr || validate.detail,
    })
  }

  const up = await execSafe('docker', ['compose', '-f', docker.composePath, 'up', '--build', '-d'], {
    cwd: config.activeRepoPath,
    timeout: 180_000,
    maxBuffer: 512 * 1024,
  })
  const health = await getLocalRuntime(config)
  return finishDeployment(stateStore, deployment.id, {
    status: up.ok ? 'passed' : 'failed',
    healthAfterDeploy: health,
    logs: [up.stdout, up.stderr || up.detail].filter(Boolean).join('\n'),
  })
}

async function rollbackPrevious(config, stateStore, note = '') {
  const vps = await getVpsRuntime(config)
  const deployment = await createDeploymentRecord(stateStore, {
    environment: 'vps',
    adapter: 'rollback',
    requestedRef: vps.previousRelease || null,
    rollbackNotes: note || 'Rollback requested without operator note.',
  })

  if (!vps.previousRelease) {
    return finishDeployment(stateStore, deployment.id, {
      status: 'failed',
      logs: 'No previous release is recorded.',
    })
  }

  if (process.env.YENEDESK_ENABLE_LOCAL_VPS_ROLLBACK !== '1') {
    return finishDeployment(stateStore, deployment.id, {
      status: 'blocked',
      logs: 'Local VPS rollback execution is disabled. Use a protected rollback workflow or set YENEDESK_ENABLE_LOCAL_VPS_ROLLBACK=1 on the VPS host.',
    })
  }

  const script = path.join(vps.activeTarget || path.join(vps.appRoot, 'current'), 'deploy', 'digitalocean', 'rollback.sh')
  if (!(await exists(script))) {
    return finishDeployment(stateStore, deployment.id, {
      status: 'failed',
      logs: `Rollback script not found: ${script}`,
    })
  }

  const result = await execSafe('bash', [script, 'previous'], {
    cwd: path.dirname(script),
    timeout: 120_000,
    maxBuffer: 512 * 1024,
  })
  const health = await getLocalRuntime(config)
  return finishDeployment(stateStore, deployment.id, {
    status: result.ok ? 'passed' : 'failed',
    healthAfterDeploy: health,
    logs: [result.stdout, result.stderr || result.detail].filter(Boolean).join('\n'),
  })
}

async function getDeploymentStatus(config, stateStore) {
  const [source, local, docker, vps, deployments] = await Promise.all([
    getLocalSource(config),
    getLocalRuntime(config),
    getDockerRuntime(config),
    getVpsRuntime(config),
    stateStore.listDeployments(25),
  ])

  const latest = deployments[0] || null
  return {
    generatedAt: new Date().toISOString(),
    source,
    environments: { local, docker, vps },
    latestDeploy: latest,
    history: deployments,
  }
}

async function createDeploymentRecord(stateStore, record) {
  return stateStore.appendDeployment({
    status: 'running',
    environment: record.environment,
    adapter: record.adapter,
    requestedRef: record.requestedRef || null,
    commit: record.commit || null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    healthAfterDeploy: null,
    rollbackNotes: record.rollbackNotes || null,
    logs: record.logs || '',
  })
}

async function finishDeployment(stateStore, id, patch) {
  return stateStore.updateDeployment(id, {
    ...patch,
    finishedAt: new Date().toISOString(),
  })
}

export function createDeploymentManager(config, stateStore) {
  return {
    getStatus: () => getDeploymentStatus(config, stateStore),
    preflight: async (adapter) => {
      if (adapter === 'docker') return runDockerPreflight(config)
      return runLocalPreflight(config)
    },
    deploy: async (adapter) => {
      if (adapter === 'docker') return deployDocker(config, stateStore)
      return deployLocal(config, stateStore)
    },
    rollbackPrevious: (note) => rollbackPrevious(config, stateStore, note),
    createRecord: (record) => createDeploymentRecord(stateStore, record),
    finishRecord: (id, patch) => finishDeployment(stateStore, id, patch),
    getDockerRuntime: () => getDockerRuntime(config),
    checkLocalHealth: () => getLocalRuntime(config),
  }
}
