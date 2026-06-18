import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { z } from 'zod/v4'
import { formatAccessListResult } from '../formatters/access-list.js'
import {
  createFailureResult,
  createSuccessResult,
  normalizeResult,
  startTimer,
} from '../mcp-result.js'
import { accessListInputSchema, mcpResponseOutputSchema } from '../schemas.js'
import { toSdkTransactionCall } from '../sdk-normalize.js'
import type { ToolContext } from '../types.js'

type AccessListInput = z.infer<typeof accessListInputSchema>

export interface GenerateAccessListToolContext {
  client: Pick<ToolContext['client'], 'generateAccessList'>
  config: ToolContext['config']
}

export function registerGenerateAccessListTool(
  server: McpServer,
  context: ToolContext,
): void {
  server.registerTool(
    'altitrace_generate_access_list',
    {
      title: 'Generate Access List',
      description:
        'Generate an EIP-2930-style access list for one transaction call.',
      inputSchema: accessListInputSchema,
      outputSchema: mcpResponseOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) => runGenerateAccessList(input, context),
  )
}

export async function runGenerateAccessList(
  input: AccessListInput,
  context: GenerateAccessListToolContext,
  startedAt = startTimer(),
) {
  const responseMode = input.responseMode || 'summary'

  try {
    const options =
      input.block === undefined ? undefined : { block: input.block }
    const result = await context.client.generateAccessList(
      toSdkTransactionCall(input.call),
      options,
    )
    const formatted = formatAccessListResult(result, responseMode)

    return createSuccessResult({
      operation: 'altitrace_generate_access_list',
      summary: formatted.summary,
      result: normalizeResult(formatted.result),
      suggestions: formatted.suggestions,
      config: context.config,
      responseMode,
      startedAt,
    })
  } catch (error) {
    return createFailureResult({
      operation: 'altitrace_generate_access_list',
      error,
      config: context.config,
      responseMode,
      startedAt,
    })
  }
}
