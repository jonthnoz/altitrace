import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import { formatTraceManyResult } from '../formatters/trace.js'
import { assignDefined } from '../json.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import { mcpResponseOutputSchema, traceBundleInputSchema } from '../schemas.js'
import { toSdkBundles, toSdkStateContext } from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'
import {
  type DirectTraceBundleOptions,
  TRACE_LIMITS_CAVEAT,
  toDirectTracerOptions,
} from './trace-options.js'

type TraceBundleInput = z.infer<typeof traceBundleInputSchema>

export interface TraceBundleToolContext {
  client: Pick<ToolContext['client'], 'traceCallMany'>
  config: ToolContext['config']
}

export function registerTraceBundleTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_trace_bundle',
    {
      title: 'Trace Bundle',
      description: `Trace chained transaction bundles with cumulative state context. ${TRACE_LIMITS_CAVEAT}`,
      inputSchema: traceBundleInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runTraceBundle(input, context),
  )
}

export async function runTraceBundle(
  input: TraceBundleInput,
  context: TraceBundleToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const options: DirectTraceBundleOptions = toDirectTracerOptions(
      input.tracers,
    )
    assignDefined(
      options,
      'stateContext',
      toSdkStateContext(input.stateContext),
    )

    const traces = await context.client.traceCallMany(
      toSdkBundles(input.bundles),
      options,
    )
    const formatted = formatTraceManyResult(traces, {
      responseMode,
      maxCallDepth: input.maxCallDepth,
      maxLogs: input.maxLogs,
      maxStructLogs: input.maxStructLogs,
      maxPrestateAccounts: input.maxPrestateAccounts,
      maxPrestateStorageSlots: input.maxPrestateStorageSlots,
      includeRaw: input.includeRaw,
    })

    return createSuccessResult({
      operation: 'altitrace_trace_bundle',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_trace_bundle',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
