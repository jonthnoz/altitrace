import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import { formatSimulationResult } from '../formatters/simulation.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import {
  mcpResponseOutputSchema,
  simulateBundleInputSchema,
} from '../schemas.js'
import {
  toSdkBlockOverrides,
  toSdkSimulationStateOverrides,
  toSdkTransactionCall,
} from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'
import { buildSimulationRequest } from './simulation-request.js'

type SimulateBundleInput = z.infer<typeof simulateBundleInputSchema>

export interface SimulateBundleToolContext {
  client: Pick<ToolContext['client'], 'executeSimulation'>
  config: ToolContext['config']
}

export function registerSimulateBundleTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_simulate_bundle',
    {
      title: 'Simulate Bundle',
      description:
        'Simulate multiple sequential HyperEVM transaction calls in one request.',
      inputSchema: simulateBundleInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runSimulateBundle(input, context),
  )
}

export async function runSimulateBundle(
  input: SimulateBundleInput,
  context: SimulateBundleToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const request = buildSimulationRequest({
      calls: input.calls.map(toSdkTransactionCall),
      block: input.block,
      validation: input.validation,
      traceAssetChanges: input.traceAssetChanges,
      traceTransfers: input.traceTransfers,
      account: input.account,
      stateOverrides: toSdkSimulationStateOverrides(input.stateOverrides),
      blockOverrides: toSdkBlockOverrides(input.blockOverrides),
    })
    const result = await context.client.executeSimulation(request)
    const formatted = formatSimulationResult(result, {
      responseMode,
      includeRequest: request,
    })

    return createSuccessResult({
      operation: 'altitrace_simulate_bundle',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_simulate_bundle',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
