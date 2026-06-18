import { describe, expect, test } from 'bun:test'
import type { Bundle } from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  runTraceBundle,
  type TraceBundleToolContext,
} from '../src/tools/trace-bundle.js'
import {
  CALL,
  CONFIG,
  createTraceResult,
  getDiagnostics,
  getResultList,
  getStructuredContent,
  getSummary,
} from './tool-fixtures.js'

describe('altitrace_trace_bundle tool handler', () => {
  test('returns success and failure counts for traced bundles', async () => {
    const bundles: Bundle[] = []

    const response = await runTraceBundle(
      {
        bundles: [
          { transactions: [CALL] },
          { transactions: [{ ...CALL, value: '0x1' }] },
        ],
        responseMode: 'summary',
      },
      createToolContext(bundles, []),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.bundleCount).toBe(2)
    expect(summary.successCount).toBe(1)
    expect(summary.failedCount).toBe(1)
    expect(bundles).toHaveLength(2)
  })

  test('returns per-bundle results in full mode', async () => {
    const response = await runTraceBundle(
      { bundles: [{ transactions: [CALL] }], responseMode: 'full' },
      createToolContext([], []),
      startTimer(),
    )
    const result = getResultList(getStructuredContent(response))

    expect(result).toHaveLength(2)
  })

  test('forwards stateContext and tracer flags to traceCallMany', async () => {
    const bundles: Bundle[] = []
    const options: unknown[] = []

    await runTraceBundle(
      {
        bundles: [{ transactions: [CALL] }],
        responseMode: 'summary',
        stateContext: { block: 'latest', txIndex: { Index: 0 } },
        tracers: { callTracer: true, structLogger: true },
      },
      createToolContext(bundles, options),
      startTimer(),
    )

    expect(options).toHaveLength(1)
    expect(options[0]).toEqual({
      callTracer: true,
      prestateTracer: true,
      structLogger: true,
      fourByteTracer: false,
      stateContext: { block: 'latest', txIndex: { Index: 0 } },
    })
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: TraceBundleToolContext = {
      config: CONFIG,
      client: {
        traceCallMany: async () => {
          throw new Error('trace bundle unavailable')
        },
      },
    }

    const response = await runTraceBundle(
      { bundles: [{ transactions: [CALL] }], responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'trace bundle unavailable' },
    ])
  })
})

function createToolContext(
  bundles: Bundle[],
  options: unknown[],
): TraceBundleToolContext {
  return {
    config: CONFIG,
    client: {
      traceCallMany: async (traceBundles, traceOptions) => {
        bundles.push(...traceBundles)
        options.push(traceOptions)
        return [
          createTraceResult({ success: true }),
          createTraceResult({ success: false }),
        ]
      },
    },
  }
}
