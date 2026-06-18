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
  simulateTransactionInputSchema,
} from '../schemas.js'
import {
  toSdkBlockOverrides,
  toSdkSimulationStateOverrides,
  toSdkTransactionCall,
} from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'
import { buildSimulationRequest } from './simulation-request.js'

type SimulateTransactionInput = z.infer<typeof simulateTransactionInputSchema>

export interface SimulateTransactionToolContext {
  client: Pick<ToolContext['client'], 'executeSimulation'>
  config: ToolContext['config']
}

export function registerSimulateTransactionTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_simulate_transaction',
    {
      title: 'Simulate Transaction',
      description:
        'Simulate one HyperEVM transaction with optional state and block overrides.',
      inputSchema: simulateTransactionInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runSimulateTransaction(input, context),
  )
}

export async function runSimulateTransaction(
  input: SimulateTransactionInput,
  context: SimulateTransactionToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const request = buildSimulationRequest({
      calls: [toSdkTransactionCall(input.call)],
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
      operation: 'altitrace_simulate_transaction',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_simulate_transaction',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
