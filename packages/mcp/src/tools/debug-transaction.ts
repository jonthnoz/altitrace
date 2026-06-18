import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import { formatTraceResult } from '../formatters/trace.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import {
  debugTransactionInputSchema,
  mcpResponseOutputSchema,
} from '../schemas.js'
import type { ToolContext } from '../types.js'
import { TRACE_LIMITS_CAVEAT, toDirectTracerOptions } from './trace-options.js'

type DebugTransactionInput = z.infer<typeof debugTransactionInputSchema>

export interface DebugTransactionToolContext {
  client: Pick<ToolContext['client'], 'traceTransaction'>
  config: ToolContext['config']
}

export function registerDebugTransactionTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_debug_transaction',
    {
      title: 'Debug Transaction',
      description: `Trace and debug an already executed transaction by transaction hash. ${TRACE_LIMITS_CAVEAT}`,
      inputSchema: debugTransactionInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runDebugTransaction(input, context),
  )
}

export async function runDebugTransaction(
  input: DebugTransactionInput,
  context: DebugTransactionToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const trace = await context.client.traceTransaction(
      input.transactionHash,
      toDirectTracerOptions(input.tracers),
    )
    const formatted = formatTraceResult(trace, {
      responseMode,
      maxCallDepth: input.maxCallDepth,
      maxLogs: input.maxLogs,
      maxStructLogs: input.maxStructLogs,
      maxPrestateAccounts: input.maxPrestateAccounts,
      maxPrestateStorageSlots: input.maxPrestateStorageSlots,
      includeRaw: input.includeRaw,
    })

    return createSuccessResult({
      operation: 'altitrace_debug_transaction',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_debug_transaction',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
