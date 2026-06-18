import type { CallFrame, ExtendedTracerResponse } from '@altitrace/sdk/types'
import type { JsonObject, JsonValue } from '../json.js'
import { toJsonValue } from '../json.js'
import type { RawTruncationInfo, ResponseMode } from '../types.js'

const DEFAULT_MAX_LOGS = 100

export interface TraceFormatOptions {
  responseMode: ResponseMode
  maxCallDepth?: number | undefined
  maxLogs?: number | undefined
  maxStructLogs?: number | undefined
  maxPrestateAccounts?: number | undefined
  maxPrestateStorageSlots?: number | undefined
  includeRaw?: boolean | undefined
}

function getTraceLimits(options: TraceFormatOptions) {
  const isFull = options.responseMode === 'full'
  return {
    maxCallDepth: options.maxCallDepth ?? (isFull ? 64 : 8),
    maxLogs: options.maxLogs ?? (isFull ? 1_000 : DEFAULT_MAX_LOGS),
    maxStructLogs: options.maxStructLogs ?? (isFull ? 25_000 : 1_000),
    maxPrestateAccounts: options.maxPrestateAccounts ?? (isFull ? 100 : 50),
    maxPrestateStorageSlots:
      options.maxPrestateStorageSlots ?? (isFull ? 500 : 100),
  }
}

type TraceLimits = ReturnType<typeof getTraceLimits>

export function formatTraceResult(
  trace: ExtendedTracerResponse,
  options: TraceFormatOptions,
): { summary: JsonObject; result: JsonValue; suggestions: string[] } {
  const limits = getTraceLimits(options)
  const errors = trace.getErrors()
  const allLogs = trace.getAllLogs()
  const logs = allLogs.slice(0, limits.maxLogs)
  const accessedStorage = trace.getAccessedStorageSlots()
  const accessedAccounts = trace.getAccessedAccounts()
  const functionSignatures = trace.getFunctionSignatures()

  const summary: JsonObject = {
    status: trace.isSuccess() ? 'success' : 'failed',
    gasUsed: trace.getTotalGasUsed().toString(),
    callCount: trace.getCallCount(),
    maxDepth: trace.getMaxDepth(),
    errorCount: errors.length,
    logCount: allLogs.length,
    returnedLogCount: logs.length,
    logsTruncated: logs.length < allLogs.length,
    accessedAccountCount: accessedAccounts.length,
    accessedStorageSlotCount: accessedStorage.length,
    functionSignatureCount: functionSignatures.length,
  }

  const compact: JsonObject = {
    status: trace.isSuccess() ? 'success' : 'failed',
    gasUsed: trace.getTotalGasUsed().toString(),
    errors,
    rootCall: trace.callTracer?.rootCall
      ? summarizeCallFrame(trace.callTracer.rootCall, 0, limits)
      : null,
    logs: toJsonValue(logs),
    accessedAccounts,
    accessedStorageSlots: toJsonValue(accessedStorage),
    functionSignatures,
    receipt: toJsonValue(trace.receipt || null),
  }

  const includeRaw = options.responseMode === 'full' || options.includeRaw
  let full: JsonObject
  if (includeRaw) {
    const { raw, truncation } = limitTraceRaw(trace, limits)
    full = {
      ...compact,
      raw,
      rawTruncation: toJsonValue(truncation),
    }
  } else {
    full = compact
  }

  return {
    summary,
    result: full,
    suggestions: trace.isSuccess()
      ? []
      : [
          'Inspect the first reverted call frame and compare input calldata with the expected ABI.',
          'Enable prestate tracing for state-diff oriented debugging if it was not enabled.',
        ],
  }
}

export function formatTraceManyResult(
  traces: readonly ExtendedTracerResponse[],
  options: TraceFormatOptions,
): { summary: JsonObject; result: JsonValue; suggestions: string[] } {
  const formatted = traces.map((trace, index) => {
    const item = formatTraceResult(trace, options)
    return {
      index,
      summary: item.summary,
      result: item.result,
    }
  })

  const failedCount = formatted.filter(
    (item) => item.summary.status !== 'success',
  ).length

  return {
    summary: {
      bundleCount: traces.length,
      failedCount,
      successCount: traces.length - failedCount,
    },
    result: formatted,
    suggestions:
      failedCount > 0
        ? [
            'Inspect the first failed bundle trace and compare prior state context.',
          ]
        : [],
  }
}

function summarizeCallFrame(
  frame: CallFrame,
  depth: number,
  limits: TraceLimits,
): JsonObject {
  const calls = frame.calls || []
  const includeChildren = depth < limits.maxCallDepth

  return {
    type: frame.callType,
    from: frame.from || null,
    to: frame.to || null,
    value: frame.value || null,
    gas: frame.gas,
    gasUsed: frame.gasUsed,
    input: frame.input || null,
    output: frame.output || null,
    reverted: frame.reverted,
    error: frame.error || null,
    revertReason: frame.revertReason || null,
    logs: toJsonValue((frame.logs || []).slice(0, limits.maxLogs)),
    calls:
      includeChildren && calls.length > 0
        ? calls.map((child) => summarizeCallFrame(child, depth + 1, limits))
        : [],
    truncatedSubcalls: includeChildren ? 0 : calls.length,
  }
}

interface CallTracerFlags {
  depthTruncated: boolean
  logsTruncated: boolean
}

function limitRawCallFrame(
  frame: CallFrame,
  depth: number,
  limits: TraceLimits,
  flags: CallTracerFlags,
): CallFrame {
  const calls = frame.calls || []
  const includeChildren = depth < limits.maxCallDepth
  const originalLogs = frame.logs || []
  const slicedLogs = originalLogs.slice(0, limits.maxLogs)
  if (slicedLogs.length < originalLogs.length) {
    flags.logsTruncated = true
  }
  if (!includeChildren && calls.length > 0) {
    flags.depthTruncated = true
  }
  return {
    ...frame,
    logs: slicedLogs,
    calls:
      includeChildren && calls.length > 0
        ? calls.map((child) =>
            limitRawCallFrame(child, depth + 1, limits, flags),
          )
        : [],
  }
}

interface PrestateSectionStats {
  accountsReturned: number
  accountsTruncated: boolean
  storageTruncated: boolean
}

function limitRawPrestateSection(
  section: JsonObject,
  limits: TraceLimits,
): { value: JsonObject; stats: PrestateSectionStats } {
  const entries = Object.entries(section)
  const keptEntries = entries.slice(0, limits.maxPrestateAccounts)
  const accountsTruncated = keptEntries.length < entries.length
  let storageTruncated = false
  const next: JsonObject = {}

  for (const [address, accountValue] of keptEntries) {
    if (
      accountValue === null ||
      typeof accountValue !== 'object' ||
      Array.isArray(accountValue)
    ) {
      next[address] = accountValue
      continue
    }
    const account = accountValue as JsonObject
    const storage = account.storage
    if (
      storage !== null &&
      storage !== undefined &&
      typeof storage === 'object' &&
      !Array.isArray(storage)
    ) {
      const slotEntries = Object.entries(storage as JsonObject)
      const keptSlots = slotEntries.slice(0, limits.maxPrestateStorageSlots)
      if (keptSlots.length < slotEntries.length) {
        storageTruncated = true
      }
      const newStorage: JsonObject = {}
      for (const [slot, value] of keptSlots) {
        newStorage[slot] = value
      }
      next[address] = { ...account, storage: newStorage }
    } else {
      next[address] = account
    }
  }

  return {
    value: next,
    stats: {
      accountsReturned: keptEntries.length,
      accountsTruncated,
      storageTruncated,
    },
  }
}

interface PrestateSectionFlags {
  default?: PrestateSectionStats
  pre?: PrestateSectionStats
  post?: PrestateSectionStats
}

function limitRawPrestate(
  prestate: JsonObject,
  limits: TraceLimits,
  sectionFlags: PrestateSectionFlags,
): JsonObject {
  const isDiffMode = 'pre' in prestate && 'post' in prestate
  if (isDiffMode) {
    const result: JsonObject = { ...prestate }
    const preValue = prestate.pre
    const postValue = prestate.post
    if (
      preValue !== null &&
      typeof preValue === 'object' &&
      !Array.isArray(preValue)
    ) {
      const { value, stats } = limitRawPrestateSection(
        preValue as JsonObject,
        limits,
      )
      result.pre = value
      sectionFlags.pre = stats
    }
    if (
      postValue !== null &&
      typeof postValue === 'object' &&
      !Array.isArray(postValue)
    ) {
      const { value, stats } = limitRawPrestateSection(
        postValue as JsonObject,
        limits,
      )
      result.post = value
      sectionFlags.post = stats
    }
    return result
  }

  const { value, stats } = limitRawPrestateSection(prestate, limits)
  sectionFlags.default = stats
  return value
}

function limitTraceRaw(
  trace: ExtendedTracerResponse,
  limits: TraceLimits,
): { raw: JsonObject; truncation: RawTruncationInfo } {
  const raw = toJsonValue(trace) as JsonObject
  const truncation: RawTruncationInfo = {}

  const callTracer = asObject(raw.callTracer)
  if (callTracer?.rootCall) {
    const flags: CallTracerFlags = {
      depthTruncated: false,
      logsTruncated: false,
    }
    callTracer.rootCall = toJsonValue(
      limitRawCallFrame(
        callTracer.rootCall as unknown as CallFrame,
        0,
        limits,
        flags,
      ),
    )
    truncation.callTracer = {
      maxDepthApplied: limits.maxCallDepth,
      logsPerFrameLimit: limits.maxLogs,
      depthTruncated: flags.depthTruncated,
      logsTruncated: flags.logsTruncated,
    }
  }

  const prestate = asObject(raw.prestateTracer)
  if (prestate) {
    const sectionFlags: PrestateSectionFlags = {}
    raw.prestateTracer = limitRawPrestate(prestate, limits, sectionFlags)
    truncation.prestateTracer = {
      accountsLimit: limits.maxPrestateAccounts,
      storageSlotsPerAccountLimit: limits.maxPrestateStorageSlots,
      sections: sectionFlags,
    }
  }

  const structLogger = asObject(raw.structLogger)
  if (structLogger && Array.isArray(structLogger.structLogs)) {
    const originalStructLogs = structLogger.structLogs
    const slicedStructLogs = originalStructLogs.slice(0, limits.maxStructLogs)
    structLogger.structLogs = slicedStructLogs
    truncation.structLogger = {
      structLogsLimit: limits.maxStructLogs,
      structLogsReturned: slicedStructLogs.length,
      structLogsTruncated: slicedStructLogs.length < originalStructLogs.length,
    }
  }

  return { raw, truncation }
}

// Tiny type-narrowing helper. Reintroduced after dead-code cleanup removed
// the previous `getObject`. Both limitTraceRaw and limitRawCallFrame need it.
function asObject(value: JsonValue | undefined): JsonObject | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value
  }
  return undefined
}
