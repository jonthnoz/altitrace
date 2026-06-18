import { describe, expect, test } from 'bun:test'
import type {
  ExtendedTracerResponse,
  TransactionCall,
} from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  runTraceCall,
  type TraceCallToolContext,
} from '../src/tools/trace-call.js'
import {
  CALL,
  CONFIG,
  createTraceResult,
  getDiagnostics,
  getResult,
  getStructuredContent,
  getSummary,
  OTHER_ADDRESS,
  SLOT,
  VALUE,
} from './tool-fixtures.js'

describe('altitrace_trace_call tool handler', () => {
  test('forwards trace call overrides through the direct SDK method', async () => {
    const calls: TransactionCall[] = []
    const options: unknown[] = []

    const response = await runTraceCall(
      {
        call: CALL,
        block: 'latest',
        stateOverrides: {
          [OTHER_ADDRESS]: {
            storage: {
              [SLOT]: VALUE,
            },
          },
        },
        blockOverrides: { number: '0x1234' },
        tracers: { callTracer: true, prestateTracer: true },
        responseMode: 'summary',
      },
      createToolContext(calls, options),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.status).toBe('success')
    expect(calls).toEqual([CALL])
    expect(options).toEqual([
      {
        callTracer: true,
        prestateTracer: true,
        structLogger: false,
        fourByteTracer: false,
        block: 'latest',
        stateOverrides: {
          [OTHER_ADDRESS]: {
            storage: {
              [SLOT]: VALUE,
            },
          },
        },
        blockOverrides: { number: '0x1234' },
      },
    ])
  })

  test('forwards explicit `callTracer: false` opt-out to the SDK', async () => {
    const options: unknown[] = []

    await runTraceCall(
      {
        call: CALL,
        tracers: { callTracer: false },
        responseMode: 'summary',
      },
      createToolContext([], options),
      startTimer(),
    )

    expect(options).toEqual([
      {
        callTracer: false,
        prestateTracer: true,
        structLogger: false,
        fourByteTracer: false,
      },
    ])
  })

  test('returns raw trace payload in full mode', async () => {
    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContext([], []),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeDefined()
  })

  test('full mode lifts bounds to schema maximums but does not remove them', async () => {
    const trace = createTraceResult({
      childDepth: 12,
      logCount: 200,
      structLogCount: 5_000,
    })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)
    const result = getResult(structured)

    expect(summary.logsTruncated).toBe(false)
    expect(summary.returnedLogCount).toBe(200)

    const rootCall = result.rootCall as Record<string, unknown>
    expect(drillToDeepest(rootCall).depth).toBe(12)
    expect(rootCall.truncatedSubcalls).toBe(0)

    const raw = result.raw as Record<string, unknown>
    const structLogger = raw.structLogger as Record<string, unknown>
    expect(Array.isArray(structLogger.structLogs)).toBe(true)
    expect((structLogger.structLogs as unknown[]).length).toBe(5_000)
  })

  test('full mode caps struct logs at the 25_000 ceiling', async () => {
    const trace = createTraceResult({ structLogCount: 30_000 })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const structLogger = raw.structLogger as Record<string, unknown>

    expect((structLogger.structLogs as unknown[]).length).toBe(25_000)

    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const structLoggerTruncation = rawTruncation.structLogger as Record<
      string,
      unknown
    >
    expect(structLoggerTruncation.structLogsTruncated).toBe(true)
    expect(structLoggerTruncation.structLogsLimit).toBe(25_000)
    expect(structLoggerTruncation.structLogsReturned).toBe(25_000)
  })

  test('full mode honours user-supplied tighter caps', async () => {
    const trace = createTraceResult({
      childDepth: 12,
      logCount: 200,
      structLogCount: 5_000,
    })

    const response = await runTraceCall(
      {
        call: CALL,
        responseMode: 'full',
        maxCallDepth: 2,
        maxLogs: 5,
        maxStructLogs: 10,
      },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)
    const result = getResult(structured)

    expect(summary.returnedLogCount).toBe(5)
    expect(summary.logsTruncated).toBe(true)

    const rootCall = result.rootCall as Record<string, unknown>
    expect(drillToDeepest(rootCall).depth).toBe(2)

    const raw = result.raw as Record<string, unknown>
    const structLogger = raw.structLogger as Record<string, unknown>
    expect((structLogger.structLogs as unknown[]).length).toBe(10)
  })

  test('compact mode keeps the historical depth and log defaults', async () => {
    const trace = createTraceResult({ childDepth: 12, logCount: 200 })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'summary' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)
    const result = getResult(structured)

    expect(summary.returnedLogCount).toBe(100)

    const rootCall = result.rootCall as Record<string, unknown>
    // Default depth cap is 8, so the deepest included frame is at depth 8
    // (root is depth 0, includes children while depth < 8 → frames 0..8 included).
    // The frame at depth 8 has truncatedSubcalls > 0 because its child would be depth 9.
    const deepest = drillToDeepest(rootCall)
    expect(deepest.depth).toBe(8)
    expect(deepest.frame.truncatedSubcalls).toBe(1)
  })

  test('summary + includeRaw + maxCallDepth caps raw rootCall while preserving SDK shape', async () => {
    const trace = createTraceResult({ childDepth: 10 })

    const response = await runTraceCall(
      {
        call: CALL,
        includeRaw: true,
        maxCallDepth: 4,
        responseMode: 'summary',
      },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const callTracer = raw.callTracer as Record<string, unknown>
    const rootCall = callTracer.rootCall as Record<string, unknown>

    // SDK shape preserved: callType (not `type`), and original keys present.
    expect(rootCall.callType).toBe('CALL')
    expect(rootCall.type).toBeUndefined()
    expect('truncatedSubcalls' in rootCall).toBe(false)

    const deepest = drillToDeepest(rootCall)
    expect(deepest.depth).toBe(4)

    // Pick a frame at depth 2 and verify all 6 SDK CallFrame keys exist.
    let frame = rootCall
    for (let i = 0; i < 2; i += 1) {
      const calls = frame.calls as Record<string, unknown>[]
      const next = calls[0]
      if (!next) throw new Error('missing nested frame')
      frame = next
    }
    expect(frame.callType).toBe('CALL')
    expect(frame.depth).toBe(2)
    expect(frame.gas).toBeDefined()
    expect(frame.gasUsed).toBeDefined()
    expect(frame.from).toBeDefined()
    expect(frame.to).toBeDefined()

    // childDepth=10 > maxCallDepth=4 → depth truncation flag set.
    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const callTracerTruncation = rawTruncation.callTracer as Record<
      string,
      unknown
    >
    expect(callTracerTruncation.depthTruncated).toBe(true)
    expect(callTracerTruncation.maxDepthApplied).toBe(4)
  })

  test('full mode raw rootCall is not depth-capped under defaults', async () => {
    const trace = createTraceResult({ childDepth: 10 })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const callTracer = raw.callTracer as Record<string, unknown>
    const rootCall = callTracer.rootCall as Record<string, unknown>

    // 10 < default 64 → no truncation.
    expect(drillToDeepest(rootCall).depth).toBe(10)

    // Shape preserved.
    expect(rootCall.callType).toBe('CALL')
    expect(rootCall.type).toBeUndefined()
    expect('truncatedSubcalls' in rootCall).toBe(false)
  })

  test('per-frame log limit is applied to raw rootCall', async () => {
    const trace = createTraceResult({ logCount: 50 })

    const response = await runTraceCall(
      {
        call: CALL,
        includeRaw: true,
        maxLogs: 5,
        responseMode: 'summary',
      },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const callTracer = raw.callTracer as Record<string, unknown>
    const rootCall = callTracer.rootCall as Record<string, unknown>
    const logs = rootCall.logs as unknown[]

    expect(logs.length).toBe(5)

    // Shape preserved.
    expect(rootCall.callType).toBe('CALL')
    expect(rootCall.depth).toBe(0)

    // 50 frame logs sliced to 5 → logsTruncated flag set.
    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const callTracerTruncation = rawTruncation.callTracer as Record<
      string,
      unknown
    >
    expect(callTracerTruncation.logsTruncated).toBe(true)
    expect(callTracerTruncation.logsPerFrameLimit).toBe(5)
  })

  test('summary + includeRaw bounds default-mode prestate accounts at the summary cap', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 100,
      prestateStorageSlotCount: 1,
    })

    const response = await runTraceCall(
      { call: CALL, includeRaw: true, responseMode: 'summary' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const prestateTracer = raw.prestateTracer as Record<string, unknown>

    expect(Object.keys(prestateTracer).length).toBe(50)

    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const prestateTruncation = rawTruncation.prestateTracer as Record<
      string,
      unknown
    >
    const sections = prestateTruncation.sections as Record<string, unknown>
    const defaultSection = sections.default as Record<string, unknown>
    expect(defaultSection.accountsReturned).toBe(50)
    expect(defaultSection.accountsTruncated).toBe(true)
  })

  test('summary + includeRaw bounds prestate storage slots per account', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 1,
      prestateStorageSlotCount: 200,
    })

    const response = await runTraceCall(
      { call: CALL, includeRaw: true, responseMode: 'summary' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const prestateTracer = raw.prestateTracer as Record<string, unknown>

    const onlyAccount = Object.values(prestateTracer)[0] as Record<
      string,
      unknown
    >
    const storage = onlyAccount.storage as Record<string, unknown>
    expect(Object.keys(storage).length).toBe(100)

    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const prestateTruncation = rawTruncation.prestateTracer as Record<
      string,
      unknown
    >
    const sections = prestateTruncation.sections as Record<string, unknown>
    const defaultSection = sections.default as Record<string, unknown>
    expect(defaultSection.storageTruncated).toBe(true)
  })

  test('diff-mode prestate bounds pre and post sections independently', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 100,
      prestateStorageSlotCount: 1,
      prestateDiffMode: true,
    })

    const response = await runTraceCall(
      { call: CALL, includeRaw: true, responseMode: 'summary' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const prestateTracer = raw.prestateTracer as Record<string, unknown>
    const pre = prestateTracer.pre as Record<string, unknown>
    const post = prestateTracer.post as Record<string, unknown>

    expect(Object.keys(pre).length).toBe(50)
    expect(Object.keys(post).length).toBe(50)

    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const prestateTruncation = rawTruncation.prestateTracer as Record<
      string,
      unknown
    >
    const sections = prestateTruncation.sections as Record<string, unknown>
    expect(sections.default).toBeUndefined()

    const preSection = sections.pre as Record<string, unknown>
    const postSection = sections.post as Record<string, unknown>
    expect(preSection.accountsTruncated).toBe(true)
    expect(postSection.accountsTruncated).toBe(true)
  })

  test('full mode bounds default-mode prestate at the full default of 100 accounts', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 300,
      prestateStorageSlotCount: 1,
    })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const raw = result.raw as Record<string, unknown>
    const prestateTracer = raw.prestateTracer as Record<string, unknown>

    expect(Object.keys(prestateTracer).length).toBe(100)

    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const prestateTruncation = rawTruncation.prestateTracer as Record<
      string,
      unknown
    >
    const sections = prestateTruncation.sections as Record<string, unknown>
    const defaultSection = sections.default as Record<string, unknown>
    expect(defaultSection.accountsReturned).toBe(100)
    expect(defaultSection.accountsTruncated).toBe(true)
  })

  test('explicit prestate caps override defaults in both summary and full modes', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 30,
      prestateStorageSlotCount: 50,
    })

    for (const responseMode of ['summary', 'full'] as const) {
      const response = await runTraceCall(
        {
          call: CALL,
          includeRaw: true,
          responseMode,
          maxPrestateAccounts: 5,
          maxPrestateStorageSlots: 10,
        },
        createToolContextWithTrace(trace),
        startTimer(),
      )
      const result = getResult(getStructuredContent(response))
      const raw = result.raw as Record<string, unknown>
      const prestateTracer = raw.prestateTracer as Record<string, unknown>

      expect(Object.keys(prestateTracer).length).toBe(5)

      const firstAccount = Object.values(prestateTracer)[0] as Record<
        string,
        unknown
      >
      const storage = firstAccount.storage as Record<string, unknown>
      expect(Object.keys(storage).length).toBe(10)

      const rawTruncation = result.rawTruncation as Record<string, unknown>
      const prestateTruncation = rawTruncation.prestateTracer as Record<
        string,
        unknown
      >
      const sections = prestateTruncation.sections as Record<string, unknown>
      const defaultSection = sections.default as Record<string, unknown>
      expect(defaultSection.accountsReturned).toBe(5)
      expect(defaultSection.accountsTruncated).toBe(true)
      expect(defaultSection.storageTruncated).toBe(true)
    }
  })

  test('full mode without overflow leaves prestate truncation flags false', async () => {
    const trace = createTraceResult({
      prestateAccountCount: 10,
      prestateStorageSlotCount: 5,
    })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'full' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))
    const rawTruncation = result.rawTruncation as Record<string, unknown>
    const prestateTruncation = rawTruncation.prestateTracer as Record<
      string,
      unknown
    >
    const sections = prestateTruncation.sections as Record<string, unknown>
    const defaultSection = sections.default as Record<string, unknown>
    expect(defaultSection.accountsTruncated).toBe(false)
    expect(defaultSection.storageTruncated).toBe(false)
    expect(defaultSection.accountsReturned).toBe(10)
  })

  test('rawTruncation is absent when raw is not included', async () => {
    const trace = createTraceResult({ prestateAccountCount: 5 })

    const response = await runTraceCall(
      { call: CALL, responseMode: 'summary' },
      createToolContextWithTrace(trace),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeUndefined()
    expect(result.rawTruncation).toBeUndefined()
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: TraceCallToolContext = {
      config: CONFIG,
      client: {
        traceCall: async () => {
          throw new Error('trace call unavailable')
        },
      },
    }

    const response = await runTraceCall(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'trace call unavailable' },
    ])
  })
})

function createToolContext(
  calls: TransactionCall[],
  options: unknown[],
): TraceCallToolContext {
  return {
    config: CONFIG,
    client: {
      traceCall: async (call, callOptions) => {
        calls.push(call)
        options.push(callOptions)
        return createTraceResult()
      },
    },
  }
}

function createToolContextWithTrace(
  trace: ExtendedTracerResponse,
): TraceCallToolContext {
  return {
    config: CONFIG,
    client: {
      traceCall: async () => trace,
    },
  }
}

function drillToDeepest(rootCall: Record<string, unknown>): {
  depth: number
  frame: Record<string, unknown>
} {
  let depth = 0
  let frame = rootCall
  while (true) {
    const calls = frame.calls as Record<string, unknown>[] | undefined
    if (!calls || calls.length === 0) break
    const next = calls[0]
    if (!next) break
    frame = next
    depth += 1
  }
  return { depth, frame }
}
