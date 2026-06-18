import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { readConfig } from './config.js'
import { createAltitraceMcpServer } from './server.js'

async function main(): Promise<void> {
  const config = readConfig()
  const server = createAltitraceMcpServer(config)
  await server.connect(new StdioServerTransport())
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack || error.message : error
  process.stderr.write(`Altitrace MCP stdio server failed: ${message}\n`)
  process.exitCode = 1
})
