import type {
  BlockOverrides,
  StateOverride,
  TransactionCall,
} from '@altitrace/sdk/types'
import type { createAltitraceClient } from './client.js'
import type { AltitraceMcpConfig } from './config.js'
import type { JsonObject, JsonValue } from './json.js'

export interface ToolContext {
  client: ReturnType<typeof createAltitraceClient>
  config: AltitraceMcpConfig
}

export interface McpDiagnosticError {
  code?: string
  message: string
  reason?: string
  contractAddress?: string
}

export interface McpDiagnostics {
  errors: McpDiagnosticError[]
  suggestions: string[]
}

export interface McpMetadata {
  baseUrl: string
  executionTimeMs?: number
  responseMode: ResponseMode
}

export type ResponseMode = 'summary' | 'full'

export interface AltitraceMcpResponse<
  TSummary extends JsonObject = JsonObject,
  TResult extends JsonValue | null = JsonValue | null,
> {
  ok: boolean
  operation: string
  summary: TSummary
  result: TResult
  diagnostics: McpDiagnostics
  metadata: McpMetadata
}

export interface TracerOptions {
  callTracer?: boolean | undefined
  prestateTracer?: boolean | undefined
  structLogger?: boolean | undefined
  fourByteTracer?: boolean | undefined
}

export interface TraceOutputOptions {
  responseMode?: ResponseMode | undefined
  maxCallDepth?: number | undefined
  maxLogs?: number | undefined
  maxStructLogs?: number | undefined
  maxPrestateAccounts?: number | undefined
  maxPrestateStorageSlots?: number | undefined
  includeRaw?: boolean | undefined
}

export interface PrestateSectionTruncation {
  accountsReturned: number
  accountsTruncated: boolean
  storageTruncated: boolean
}

export interface RawTruncationInfo {
  callTracer?: {
    maxDepthApplied: number
    logsPerFrameLimit: number
    depthTruncated: boolean
    logsTruncated: boolean
  }
  prestateTracer?: {
    accountsLimit: number
    storageSlotsPerAccountLimit: number
    // In default mode only `default` is set. In diff mode `pre` and `post`
    // are set (each bounded independently by accountsLimit) and `default`
    // is absent.
    sections: {
      default?: PrestateSectionTruncation
      pre?: PrestateSectionTruncation
      post?: PrestateSectionTruncation
    }
  }
  structLogger?: {
    structLogsLimit: number
    structLogsReturned: number
    structLogsTruncated: boolean
  }
}

export interface SimulationExecutionInput {
  calls: TransactionCall[]
  block?: string
  validation?: boolean
  traceAssetChanges?: boolean
  traceTransfers?: boolean
  account?: string
  stateOverrides?: StateOverride[]
  blockOverrides?: BlockOverrides
  responseMode?: ResponseMode
}

export interface TraceCallExecutionInput extends TraceOutputOptions {
  call: TransactionCall
  block?: string | number
  stateOverrides?: Record<string, StateOverride>
  blockOverrides?: BlockOverrides
  tracers?: TracerOptions
}
