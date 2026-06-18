import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createAltitraceClient } from './client.js'
import type { AltitraceMcpConfig } from './config.js'
import { registerAltitracePrompts } from './prompts.js'
import { registerAltitraceResources } from './resources.js'
import { registerDebugTransactionTool } from './tools/debug-transaction.js'
import { registerEstimateGasTool } from './tools/estimate-gas.js'
import { registerFetchTool } from './tools/fetch.js'
import { registerGenerateAccessListTool } from './tools/generate-access-list.js'
import { registerSearchTool } from './tools/search.js'
import { registerSimulateBundleTool } from './tools/simulate-bundle.js'
import { registerSimulateTransactionTool } from './tools/simulate-transaction.js'
import { registerTraceBundleTool } from './tools/trace-bundle.js'
import { registerTraceCallTool } from './tools/trace-call.js'
import type { ToolContext } from './types.js'

export function createAltitraceMcpServer(
  config: AltitraceMcpConfig,
): McpServer {
  const server = new McpServer(
    {
      name: config.name,
      version: config.version,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    },
  )
  const context: ToolContext = {
    client: createAltitraceClient(config),
    config,
  }

  registerSimulateTransactionTool(server, context)
  registerEstimateGasTool(server, context)
  registerDebugTransactionTool(server, context)
  registerTraceCallTool(server, context)
  registerGenerateAccessListTool(server, context)
  registerSimulateBundleTool(server, context)
  registerTraceBundleTool(server, context)
  registerSearchTool(server)
  registerFetchTool(server)
  registerAltitraceResources(server, config)
  registerAltitracePrompts(server)

  return server
}
