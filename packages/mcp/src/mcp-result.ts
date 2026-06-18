import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { AltitraceMcpConfig } from './config.js'
import {
  type JsonObject,
  type JsonValue,
  stringifyJson,
  toJsonValue,
} from './json.js'
import type {
  AltitraceMcpResponse,
  McpDiagnosticError,
  ResponseMode,
} from './types.js'

/**
 * Capture the start of a duration measurement. The returned number is a
 * monotonic, process-local reading and is **only meaningful as a delta
 * against another startTimer() call**. Do NOT pass `Date.now()` here —
 * mixing wall-clock and monotonic readings produces nonsense durations.
 */
export function startTimer(): number {
  return performance.now()
}

interface SuccessInput<TSummary extends JsonObject, TResult extends JsonValue> {
  operation: string
  summary: TSummary
  result: TResult
  config: AltitraceMcpConfig
  responseMode: ResponseMode
  startedAt: number
  suggestions?: string[]
}

interface FailureInput {
  operation: string
  error: unknown
  config: AltitraceMcpConfig
  responseMode: ResponseMode
  startedAt: number
  suggestions?: string[]
}

export function createSuccessResult<
  TSummary extends JsonObject,
  TResult extends JsonValue,
>(input: SuccessInput<TSummary, TResult>): CallToolResult {
  const envelope: AltitraceMcpResponse<TSummary, TResult> = {
    ok: true,
    operation: input.operation,
    summary: input.summary,
    result: input.result,
    diagnostics: {
      errors: [],
      suggestions: input.suggestions || [],
    },
    metadata: {
      baseUrl: input.config.baseUrl,
      executionTimeMs: Math.round(performance.now() - input.startedAt),
      responseMode: input.responseMode,
    },
  }

  // Deliberate compatibility tradeoff vs the MCP spec's SHOULD-include-the-
  // serialized-JSON guidance for backwards compatibility: shipping the full
  // payload twice (text + structuredContent) doubles wire bytes for non-trivial
  // tool responses. Modern clients consume `structuredContent` and ignore
  // `content[0].text`; older clients see a useful preview plus an explicit
  // pointer to where the full payload lives.
  const previewEnvelope = {
    ok: envelope.ok,
    operation: envelope.operation,
    summary: envelope.summary,
    diagnostics: envelope.diagnostics,
    metadata: envelope.metadata,
    resultOmitted: true,
    resultLocation: 'structuredContent.result',
  }

  return {
    content: [{ type: 'text', text: stringifyJson(previewEnvelope) }],
    structuredContent: toJsonValue(envelope) as Record<string, unknown>,
  }
}

export function createFailureResult(input: FailureInput): CallToolResult {
  const diagnostic = normalizeError(input.error)
  const envelope: AltitraceMcpResponse<JsonObject, null> = {
    ok: false,
    operation: input.operation,
    summary: {
      status: 'error',
      errorCount: 1,
    },
    result: null,
    diagnostics: {
      errors: [diagnostic],
      suggestions: input.suggestions || [
        'Check the input schema and retry with valid addresses, hashes, and hex values.',
      ],
    },
    metadata: {
      baseUrl: input.config.baseUrl,
      executionTimeMs: Math.round(performance.now() - input.startedAt),
      responseMode: input.responseMode,
    },
  }

  // Failure path mirrors the success preview shape but omits the
  // resultOmitted/resultLocation markers — the structured `result` is `null`,
  // so there's nothing to point to.
  const previewEnvelope = {
    ok: envelope.ok,
    operation: envelope.operation,
    summary: envelope.summary,
    diagnostics: envelope.diagnostics,
    metadata: envelope.metadata,
  }

  return {
    isError: true,
    content: [{ type: 'text', text: stringifyJson(previewEnvelope) }],
    structuredContent: toJsonValue(envelope) as Record<string, unknown>,
  }
}

export function normalizeResult(value: unknown): JsonValue {
  return toJsonValue(value)
}

function normalizeError(error: unknown): McpDiagnosticError {
  if (error instanceof Error) {
    return {
      code: error.name,
      message: error.message,
    }
  }

  if (typeof error === 'string') {
    return { message: error }
  }

  const json = toJsonValue(error)
  if (json !== null && typeof json === 'object' && !Array.isArray(json)) {
    const message =
      typeof json.message === 'string'
        ? json.message
        : 'Altitrace MCP tool failed'
    const diagnostic: McpDiagnosticError = { message }
    if (typeof json.code === 'string') diagnostic.code = json.code
    return diagnostic
  }

  return { message: 'Altitrace MCP tool failed' }
}
