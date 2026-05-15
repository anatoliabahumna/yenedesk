import { redactValue } from './audit.js'

export function createAuditLogger(auditStore) {
  async function log(req, action, result = 'ok', metadata = {}) {
    return auditStore.append({
      action,
      result,
      actor: req?.adminSession?.username || 'system',
      ip: req?.ip || req?.socket?.remoteAddress || null,
      method: req?.method || null,
      path: req?.originalUrl || req?.path || null,
      metadata: redactValue(metadata),
    })
  }

  return { log }
}
