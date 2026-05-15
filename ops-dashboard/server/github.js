import { redactValue } from './audit.js'

function isConfigured(config) {
  return Boolean(config.githubRepo && config.githubToken)
}

async function githubRequest(config, apiPath, options = {}) {
  if (!isConfigured(config)) {
    return { ok: false, status: 0, data: null, error: 'GitHub controls are not configured.' }
  }

  const response = await fetch(`https://api.github.com/repos/${config.githubRepo}${apiPath}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${config.githubToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'yenedesk-admin-dashboard',
      ...(options.headers || {}),
    },
  })
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { message: text.slice(0, 240) }
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
    error: response.ok ? '' : String(redactValue(data?.message || `GitHub request failed with ${response.status}`)),
  }
}

export async function collectCiStatus(config) {
  if (!isConfigured(config)) {
    return {
      configured: false,
      repo: config.githubRepo || null,
      deployWorkflow: config.githubDeployWorkflow,
      runs: [],
      latestGreenMain: null,
      message: 'Set YENEDESK_ADMIN_GITHUB_REPO and YENEDESK_ADMIN_GITHUB_TOKEN to enable CI/CD controls.',
    }
  }

  const runsResponse = await githubRequest(config, '/actions/runs?per_page=12')
  const runs = Array.isArray(runsResponse.data?.workflow_runs)
    ? runsResponse.data.workflow_runs.map((run) => ({
        id: run.id,
        name: run.name,
        status: run.status,
        conclusion: run.conclusion,
        event: run.event,
        branch: run.head_branch,
        sha: run.head_sha,
        shortSha: run.head_sha?.slice(0, 12),
        createdAt: run.created_at,
        updatedAt: run.updated_at,
        url: run.html_url,
      }))
    : []

  return {
    configured: true,
    repo: config.githubRepo,
    deployWorkflow: config.githubDeployWorkflow,
    runs,
    latestGreenMain: runs.find((run) => run.name === 'CI' && run.branch === 'main' && run.conclusion === 'success') || null,
    message: runsResponse.ok ? 'GitHub Actions connected.' : runsResponse.error,
  }
}

export async function dispatchDeploy(config, ref = 'main') {
  const workflow = encodeURIComponent(config.githubDeployWorkflow || 'deploy-production.yml')
  const response = await githubRequest(config, `/actions/workflows/${workflow}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ref: ref || 'main',
      inputs: { ref: ref || 'main' },
    }),
  })
  return {
    ok: response.ok || response.status === 204,
    status: response.status,
    output:
      response.ok || response.status === 204
        ? `Deployment workflow dispatched for ${ref || 'main'}.`
        : response.error,
  }
}
