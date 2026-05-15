import { loadLocalEnv } from './env.js'
import { createApp } from './app.js'
import { getAuthStatus, getConfig } from './config.js'

loadLocalEnv()

const config = getConfig()
const app = createApp(config)
const server = app.listen(config.port, config.host, () => {
  console.log(`YeneDesk Admin running on http://${config.host}:${config.port}`)
  if (!getAuthStatus(config).configured) {
    console.warn('[admin] Auth is not configured. Set YENEDESK_ADMIN_SESSION_SECRET and YENEDESK_ADMIN_PASSWORD_HASH.')
  }
})

function shutdown(signal, error) {
  if (error) console.error(`[admin] ${signal}`, error)
  else console.log(`[admin] Received ${signal}, shutting down.`)

  app.locals.shutdown?.()
  server.close(() => process.exit(error ? 1 : 0))
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('uncaughtException', (error) => shutdown('uncaughtException', error))
process.on('unhandledRejection', (reason) => shutdown('unhandledRejection', reason))
