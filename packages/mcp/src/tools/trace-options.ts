import type { BlockOverrides, StateOverride } from '@altitrace/sdk/types'
import type { TracerOptions } from '../types.js'

/**
 * Shared caveat appended to every trace tool description.
 * Single source of truth — one edit propagates to trace-call, trace-bundle,
 * and debug-transaction.
 */
export const TRACE_LIMITS_CAVEAT =
  'Full mode uses depth 64, 1_000 logs, 25_000 struct logs, and 100 prestate accounts × 500 storage slots per account by default. The first three are schema maximums (`maxCallDepth`/`maxLogs`/`maxStructLogs` can only be tightened from these values). Prestate caps default below their schema maxima and can be tightened or raised: `maxPrestateAccounts` up to 500, `maxPrestateStorageSlots` up to 2_000. When raw output is returned, check `result.rawTruncation` to see what was capped — silent partial data is a debugging hazard.'

export interface DirectTracerOptions {
  callTracer: boolean
  prestateTracer: boolean
  structLogger: boolean
  fourByteTracer: boolean
}

export interface DirectTraceCallOptions extends DirectTracerOptions {
  block?: string | number
  stateOverrides?: Record<string, StateOverride>
  blockOverrides?: BlockOverrides
}

export interface DirectTraceBundleOptions extends DirectTracerOptions {
  stateContext?: {
    block?: string
    txIndex?: '-1' | { Index: number }
  }
}

export function toDirectTracerOptions(
  tracers: TracerOptions | undefined,
): DirectTracerOptions {
  return {
    callTracer: tracers?.callTracer ?? true,
    prestateTracer: tracers?.prestateTracer ?? true,
    structLogger: tracers?.structLogger ?? false,
    fourByteTracer: tracers?.fourByteTracer ?? false,
  }
}
