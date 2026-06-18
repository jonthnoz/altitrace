import { createServer } from 'node:http'
import { buildApp } from './app.js'
import { readConfig } from './config.js'

function main(): void {
  const config = readConfig()
  const app = buildApp(config)
  const server = createServer(app)

  server.listen(config.port, config.host, () => {
    process.stderr.write(
      `Altitrace MCP HTTP server listening on http://${config.host}:${config.port}\n`,
    )
  })

  const shutdown = (): void => {
    server.close(() => process.exit(0))
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

try {
  main()
} catch (error: unknown) {
  const message = error instanceof Error ? error.stack || error.message : error
  process.stderr.write(`Altitrace MCP HTTP server failed: ${message}\n`)
  process.exitCode = 1
}
