import { collectCiStatus, dispatchDeploy } from './github.js'

export function createCicdManager(config, stateStore, deploymentManager) {
  async function getStatus() {
    return collectCiStatus(config)
  }

  async function triggerProductionDeploy(ref = 'main') {
    const requestedRef = String(ref || 'main').trim() || 'main'
    const deployment = await deploymentManager.createRecord({
      environment: 'vps',
      adapter: 'github-actions',
      requestedRef,
      rollbackNotes: 'Deploy triggered through GitHub Actions.',
    })

    try {
      const result = await dispatchDeploy(config, requestedRef)
      await deploymentManager.finishRecord(deployment.id, {
        status: result.ok ? 'queued' : 'failed',
        logs: result.output,
      })
      if (!result.ok) {
        const error = new Error(result.output || 'GitHub dispatch failed.')
        error.status = result.status || 502
        error.deploymentId = deployment.id
        throw error
      }
      return { ok: true, deploymentId: deployment.id, repo: config.githubRepo, ref: requestedRef }
    } catch (error) {
      await deploymentManager.finishRecord(deployment.id, {
        status: 'failed',
        logs: error.message,
      })
      throw error
    }
  }

  return { getStatus, triggerProductionDeploy }
}
