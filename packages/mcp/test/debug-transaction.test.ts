import { describe, expect, test } from 'bun:test'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  type DebugTransactionToolContext,
  runDebugTransaction,
} from '../src/tools/debug-transaction.js'
import {
  CONFIG,
  createTraceResult,
  getDiagnostics,
  getResult,
  getStructuredContent,
  getSummary,
  TX_HASH,
} from './tool-fixtures.js'

describe('altitrace_debug_transaction tool handler', () => {
  test('returns trace summary for a historical transaction hash', async () => {
    const hashes: string[] = []

    const response = await runDebugTransaction(
      { transactionHash: TX_HASH, responseMode: 'summary' },
      createToolContext(hashes),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.status).toBe('success')
    expect(summary.gasUsed).toBe('21000')
    expect(hashes).toEqual([TX_HASH])
  })

  test('limits logs according to maxLogs while preserving truncation metadata', async () => {
    const response = await runDebugTransaction(
      { transactionHash: TX_HASH, maxLogs: 1, responseMode: 'summary' },
      createToolContext([], createTraceResult({ logCount: 3 })),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)
    const result = getResult(structured)

    expect(summary.logCount).toBe(3)
    expect(summary.returnedLogCount).toBe(1)
    expect(summary.logsTruncated).toBe(true)
    expect(result.logs).toHaveLength(1)
  })

  test('limits per-frame logs in rootCall according to maxLogs', async () => {
    const response = await runDebugTransaction(
      { transactionHash: TX_HASH, maxLogs: 5, responseMode: 'summary' },
      createToolContext([], createTraceResult({ logCount: 50 })),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const rootCall = result.rootCall as Record<string, unknown>

    expect(rootCall.logs).toHaveLength(5)
  })

  test('forwards default tracer options when `tracers` is omitted', async () => {
    const hashes: string[] = []
    const options: unknown[] = []

    await runDebugTransaction(
      { transactionHash: TX_HASH, responseMode: 'summary' },
      createToolContext(hashes, undefined, options),
      startTimer(),
    )

    expect(options).toEqual([
      {
        callTracer: true,
        prestateTracer: true,
        structLogger: false,
        fourByteTracer: false,
      },
    ])
  })

  test('forwards explicit `prestateTracer: false` opt-out', async () => {
    const options: unknown[] = []

    await runDebugTransaction(
      {
        transactionHash: TX_HASH,
        tracers: { prestateTracer: false },
        responseMode: 'summary',
      },
      createToolContext([], undefined, options),
      startTimer(),
    )

    expect(options).toEqual([
      {
        callTracer: true,
        prestateTracer: false,
        structLogger: false,
        fourByteTracer: false,
      },
    ])
  })

  test('returns raw trace payload in full mode', async () => {
    const response = await runDebugTransaction(
      { transactionHash: TX_HASH, responseMode: 'full' },
      createToolContext([]),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeDefined()
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: DebugTransactionToolContext = {
      config: CONFIG,
      client: {
        traceTransaction: async () => {
          throw new Error('trace unavailable')
        },
      },
    }

    const response = await runDebugTransaction(
      { transactionHash: TX_HASH, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'trace unavailable' },
    ])
  })
})

function createToolContext(
  hashes: string[],
  trace = createTraceResult(),
  options?: unknown[],
): DebugTransactionToolContext {
  return {
    config: CONFIG,
    client: {
      traceTransaction: async (hash, traceOptions) => {
        hashes.push(hash)
        if (options) options.push(traceOptions)
        return trace
      },
    },
  }
}
