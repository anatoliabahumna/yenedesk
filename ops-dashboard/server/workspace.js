import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { JOB_DEFINITIONS, SERVICE_DEFINITIONS } from './actions.js'

const execFileAsync = promisify(execFile)
const GENERATED_NAMES = new Set(['node_modules', 'dist', 'build', 'DerivedData', '.derivedData', 'ci-artifacts'])
const SECRET_FILE_PATTERNS = [
  /^\.env(\..*)?$/,
  /(^|[.-])env$/,
  /\.pem$/,
  /\.key$/,
  /\.p12$/,
  /\.sqlite$/,
  /\.sqlite3$/,
  /\.db$/,
  /\.db-wal$/,
  /\.db-shm$/,
]

async function exists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function readJson(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'))
  } catch {
    return null
  }
}

function relative(workspacePath, filePath) {
  return path.relative(workspacePath, filePath) || '.'
}

async function inspectPackage(workspacePath, relativePath, label, url = null) {
  const absolutePath = path.join(workspacePath, relativePath)
  const packageJsonPath = path.join(absolutePath, 'package.json')
  const packageJson = await readJson(packageJsonPath)
  return {
    id: relativePath.replaceAll(path.sep, '-').replaceAll('/', '-').toLowerCase(),
    label,
    path: relative(workspacePath, absolutePath),
    exists: await exists(absolutePath),
    hasPackageJson: Boolean(packageJson),
    packageName: packageJson?.name || null,
    scripts: packageJson?.scripts || {},
    hasPackageLock: await exists(path.join(absolutePath, 'package-lock.json')),
    hasNodeModules: await exists(path.join(absolutePath, 'node_modules')),
    url,
  }
}

async function gitStatus(repoPath) {
  if (!(await exists(path.join(repoPath, '.git')))) {
    return { available: false, clean: null, branch: null, changedFiles: 0, detail: 'No .git directory' }
  }

  try {
    const { stdout } = await execFileAsync(
      'git',
      ['-C', repoPath, 'status', '--porcelain=v1', '--branch'],
      { timeout: 2500, maxBuffer: 64 * 1024 },
    )
    const lines = stdout.trim().split(/\r?\n/).filter(Boolean)
    const branch = lines.find((line) => line.startsWith('## '))?.slice(3) || null
    const changedFiles = lines.filter((line) => !line.startsWith('## ')).length
    return {
      available: true,
      clean: changedFiles === 0,
      branch,
      changedFiles,
      detail: changedFiles === 0 ? 'Working tree clean' : `${changedFiles} changed file(s)`,
    }
  } catch (error) {
    return {
      available: false,
      clean: null,
      branch: null,
      changedFiles: null,
      detail: error.message,
    }
  }
}

async function walkForFindings(workspacePath, startPath, options = {}) {
  const maxDepth = options.maxDepth ?? 5
  const maxFindings = options.maxFindings ?? 80
  const findings = []

  async function walk(currentPath, depth) {
    if (findings.length >= maxFindings || depth > maxDepth) return
    let entries
    try {
      entries = await fs.readdir(currentPath, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (findings.length >= maxFindings) return
      if (entry.name === '.git') {
        findings.push({
          type: 'nested-git',
          path: relative(workspacePath, path.join(currentPath, entry.name)),
          severity: depth === 0 ? 'info' : 'warning',
          detail: depth === 0 ? 'Repository metadata for active repo.' : 'Nested repository metadata found.',
        })
        continue
      }

      const fullPath = path.join(currentPath, entry.name)
      if (entry.isDirectory()) {
        if (GENERATED_NAMES.has(entry.name)) {
          findings.push({
            type: 'generated-artifact',
            path: relative(workspacePath, fullPath),
            severity: 'warning',
            detail: 'Generated dependency/build artifact inside the managed workspace.',
          })
          continue
        }
        await walk(fullPath, depth + 1)
      } else if (entry.isFile()) {
        if (SECRET_FILE_PATTERNS.some((pattern) => pattern.test(entry.name))) {
          findings.push({
            type: 'sensitive-file',
            path: relative(workspacePath, fullPath),
            severity: entry.name.startsWith('.env') ? 'warning' : 'critical',
            detail: 'Sensitive/runtime file name detected. Contents were not read.',
          })
        }
      }
    }
  }

  await walk(startPath, 0)
  return findings
}

async function fetchHealth(id, label, url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1500)
  try {
    const response = await fetch(url, { signal: controller.signal })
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

function summarizeSecurity(authStatus, findings) {
  const items = [
    {
      id: 'admin-auth',
      label: 'Admin authentication',
      status: authStatus.configured ? 'ok' : 'critical',
      detail: authStatus.configured
        ? `${authStatus.passwordAlgorithm}, HttpOnly session cookie, CSRF required`
        : 'Password hash or session secret is missing.',
    },
    {
      id: 'generated-artifacts',
      label: 'Generated artifacts',
      status: findings.some((finding) => finding.type === 'generated-artifact') ? 'warning' : 'ok',
      detail: findings.some((finding) => finding.type === 'generated-artifact')
        ? 'Generated folders are present in the workspace.'
        : 'No generated folders found in the scanned paths.',
    },
    {
      id: 'sensitive-files',
      label: 'Secrets/runtime files',
      status: findings.some((finding) => finding.type === 'sensitive-file') ? 'warning' : 'ok',
      detail: findings.some((finding) => finding.type === 'sensitive-file')
        ? 'Sensitive file names were detected. Values were not read.'
        : 'No sensitive file names found in scanned active paths.',
    },
    {
      id: 'command-boundary',
      label: 'Command boundary',
      status: 'ok',
      detail: 'Browser actions are limited to server-side allowlisted commands.',
    },
  ]

  const score = Math.max(0, 100 - items.filter((item) => item.status === 'warning').length * 12 - items.filter((item) => item.status === 'critical').length * 32)
  return { score, items, findings }
}

export async function getWorkspaceSnapshot(config, authStatus, actionManager = null) {
  const workspacePath = config.repoRoot || config.workspacePath || config.activeRepoPath
  const activeRepoPath = config.repoRoot || config.activeRepoPath || workspacePath
  const workspaceExists = await exists(workspacePath)
  const activeRepoExists = await exists(activeRepoPath)
  const packageJson = await readJson(path.join(activeRepoPath, 'package.json'))

  const sources = await Promise.all([
    inspectPackage(workspacePath, '.', 'Active root repo'),
    inspectPackage(workspacePath, 'backend', 'Backend API', `${config.backendUrl || 'http://127.0.0.1:3010'}/api/health`),
    inspectPackage(workspacePath, 'frontend', 'Web frontend', config.frontendUrl || 'http://127.0.0.1:5173'),
    inspectPackage(workspacePath, 'ops-dashboard', 'Admin dashboard', 'http://127.0.0.1:5174'),
  ])

  const iosPath = path.join(workspacePath, 'ios')
  const iosExists = await exists(iosPath)
  sources.push({
    id: 'ios',
    label: 'iOS workspace',
    path: relative(workspacePath, iosPath),
    exists: iosExists,
    hasPackageJson: false,
    packageName: null,
    scripts: {},
    hasPackageLock: false,
    hasNodeModules: false,
    url: null,
  })

  const findings = workspaceExists
    ? await walkForFindings(workspacePath, workspacePath, { maxDepth: 5, maxFindings: 100 })
    : []

  const [backendHealth, backendReady, frontendHealth] = await Promise.all([
    fetchHealth('backend-health', 'Backend health', `${config.backendUrl || 'http://127.0.0.1:3010'}/api/health`),
    fetchHealth('backend-ready', 'Backend readiness', `${config.backendUrl || 'http://127.0.0.1:3010'}/api/ready`),
    fetchHealth('frontend', 'Frontend dev server', config.frontendUrl || 'http://127.0.0.1:5173'),
  ])

  const services = actionManager?.listServices() || SERVICE_DEFINITIONS.map((service) => ({ ...service, status: 'stopped' }))
  const recentJobs = actionManager ? await actionManager.listJobs() : []

  const generatedArtifacts = findings.filter((finding) => finding.type === 'generated-artifact').length
  const sensitiveFiles = findings.filter((finding) => finding.type === 'sensitive-file').length

  return {
    generatedAt: new Date().toISOString(),
    workspace: {
      path: workspacePath,
      exists: workspaceExists,
      activeRepoPath,
      activeRepoExists,
      name: packageJson?.name || null,
      workspaces: packageJson?.workspaces || [],
      git: activeRepoExists ? await gitStatus(activeRepoPath) : null,
    },
    sources,
    health: [backendHealth, backendReady, frontendHealth],
    services,
    jobs: {
      definitions: JOB_DEFINITIONS,
      recent: recentJobs,
    },
    security: summarizeSecurity(authStatus, findings),
    metrics: {
      sourceCount: sources.filter((source) => source.exists).length,
      serviceCount: SERVICE_DEFINITIONS.length,
      jobCount: JOB_DEFINITIONS.length,
      generatedArtifacts,
      sensitiveFiles,
      scannedFindings: findings.length,
      activeRepoSizeBytes: activeRepoExists ? safeDirectorySize(activeRepoPath) : null,
    },
  }
}

function safeDirectorySize(dirPath) {
  let total = 0
  let visited = 0
  const stack = [dirPath]
  while (stack.length && visited < 4000) {
    const current = stack.pop()
    visited += 1
    let entries
    try {
      entries = fsSync.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name === '.git' || GENERATED_NAMES.has(entry.name)) continue
      const fullPath = path.join(current, entry.name)
      try {
        const stat = fsSync.statSync(fullPath)
        if (stat.isDirectory()) stack.push(fullPath)
        else total += stat.size
      } catch {
        // Ignore transient files.
      }
    }
  }
  return total
}
