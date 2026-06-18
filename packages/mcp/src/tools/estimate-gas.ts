import type { TransactionCall } from '@altitrace/sdk/types'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import {
  formatGasEstimateResult,
  type GasEstimateRequestKind,
} from '../formatters/simulation.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import { estimateGasInputSchema, mcpResponseOutputSchema } from '../schemas.js'
import {
  toSdkBlockOverrides,
  toSdkSimulationStateOverrides,
  toSdkTransactionCall,
} from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'
import { buildSimulationRequest } from './simulation-request.js'

type EstimateGasInput = z.infer<typeof estimateGasInputSchema>

export interface EstimateGasToolContext {
  client: Pick<ToolContext['client'], 'executeSimulation'>
  config: ToolContext['config']
}

export function registerEstimateGasTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_estimate_gas',
    {
      title: 'Estimate Gas',
      description:
        'Estimate gas for a single transaction or sequential bundle using Altitrace simulation output.',
      inputSchema: estimateGasInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runEstimateGas(input, context),
  )
}

export async function runEstimateGas(
  input: EstimateGasInput,
  context: EstimateGasToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const estimateInput = getEstimateGasCalls(input)
    const calls: TransactionCall[] =
      estimateInput.calls.map(toSdkTransactionCall)
    const request = buildSimulationRequest({
      calls,
      block: input.block,
      validation: input.validation,
      stateOverrides: toSdkSimulationStateOverrides(input.stateOverrides),
      blockOverrides: toSdkBlockOverrides(input.blockOverrides),
    })
    const result = await context.client.executeSimulation(request)
    const formatted = formatGasEstimateResult(
      result,
      calls,
      responseMode,
      estimateInput.requestKind,
    )

    return createSuccessResult({
      operation: 'altitrace_estimate_gas',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_estimate_gas',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}

function getEstimateGasCalls(input: EstimateGasInput): {
  calls: NonNullable<EstimateGasInput['calls']>
  requestKind: GasEstimateRequestKind
} {
  if (input.calls) {
    return { calls: input.calls, requestKind: 'bundle' }
  }

  if (input.call) {
    return { calls: [input.call], requestKind: 'single' }
  }

  throw new Error('Estimate gas input reached handler before validation.')
}
