import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import { formatTraceResult } from '../formatters/trace.js'
import { assignDefined } from '../json.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import { mcpResponseOutputSchema, traceCallInputSchema } from '../schemas.js'
import {
  toSdkBlockOverrides,
  toSdkTraceStateOverrideRecord,
  toSdkTransactionCall,
} from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'
import {
  type DirectTraceCallOptions,
  TRACE_LIMITS_CAVEAT,
  toDirectTracerOptions,
} from './trace-options.js'

type TraceCallInput = z.infer<typeof traceCallInputSchema>

export interface TraceCallToolContext {
  client: Pick<ToolContext['client'], 'traceCall'>
  config: ToolContext['config']
}

export function registerTraceCallTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_trace_call',
    {
      title: 'Trace Call',
      description: `Trace a hypothetical HyperEVM transaction call with optional state and block overrides. ${TRACE_LIMITS_CAVEAT}`,
      inputSchema: traceCallInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runTraceCall(input, context),
  )
}

export async function runTraceCall(
  input: TraceCallInput,
  context: TraceCallToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const options: DirectTraceCallOptions = toDirectTracerOptions(input.tracers)
    assignDefined(options, 'block', input.block)
    assignDefined(
      options,
      'stateOverrides',
      toSdkTraceStateOverrideRecord(input.stateOverrides),
    )
    assignDefined(
      options,
      'blockOverrides',
      toSdkBlockOverrides(input.blockOverrides),
    )

    const trace = await context.client.traceCall(
      toSdkTransactionCall(input.call),
      options,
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
      operation: 'altitrace_trace_call',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_trace_call',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
