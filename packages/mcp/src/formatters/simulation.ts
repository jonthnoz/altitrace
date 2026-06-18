import type {
  ExtendedSimulationResult,
  SimulationRequest,
  TransactionCall,
} from '@altitrace/sdk/types'
import type { JsonObject, JsonValue } from '../json.js'
import { toJsonValue } from '../json.js'
import type { ResponseMode } from '../types.js'

export interface SimulationFormatOptions {
  responseMode: ResponseMode
  includeRequest?: SimulationRequest
}

export type GasEstimateRequestKind = 'single' | 'bundle'

export function formatSimulationResult(
  result: ExtendedSimulationResult,
  options: SimulationFormatOptions,
): { summary: JsonObject; result: JsonValue; suggestions: string[] } {
  const errors = result.getErrors()
  const events = result.getDecodedEvents()
  const assetChanges = result.getAssetChangesSummary()

  const summary: JsonObject = {
    status: result.status,
    simulationId: result.simulationId,
    blockNumber: result.blockNumber,
    gasUsed: result.gasUsed,
    totalGasUsed: result.getTotalGasUsed().toString(),
    callCount: result.calls.length,
    errorCount: errors.length,
    logCount: result.getLogCount(),
    decodedEventCount: events.length,
    assetChangeCount: assetChanges.length,
  }

  const compact: JsonObject = {
    simulationId: result.simulationId,
    status: result.status,
    blockNumber: result.blockNumber,
    gasUsed: result.gasUsed,
    calls: result.calls.map((call, index) => ({
      index,
      status: call.status,
      gasUsed: call.gasUsed,
      returnData: call.returnData || null,
      error: call.error || null,
      logCount: call.logs.length,
      decodedEvents: call.logs
        .map((log) => log.decoded || null)
        .filter((event) => event !== null),
    })),
    errors,
    assetChanges: toJsonValue(assetChanges),
  }

  if (options.includeRequest) {
    compact.request = toJsonValue(options.includeRequest)
  }

  const full: JsonObject = {
    ...compact,
    raw: toJsonValue(result),
  }

  return {
    summary,
    result: options.responseMode === 'full' ? full : compact,
    suggestions: buildSimulationSuggestions(result.status, errors.length),
  }
}

export function formatGasEstimateResult(
  result: ExtendedSimulationResult,
  calls: TransactionCall[],
  responseMode: ResponseMode,
  requestKind: GasEstimateRequestKind,
): { summary: JsonObject; result: JsonValue; suggestions: string[] } {
  const errors = result.getErrors()
  const totalGasUsed = result.getTotalGasUsed().toString()

  const perCallGas = result.calls.map((call, index) => ({
    index,
    status: call.status,
    gasUsed: call.gasUsed,
    to: calls[index]?.to || null,
    error: call.error || null,
  }))

  const summary: JsonObject = {
    status: result.status,
    blockNumber: result.blockNumber,
    gasUsed: result.gasUsed,
    totalGasUsed,
    callCount: result.calls.length,
    requestKind,
    errorCount: errors.length,
  }

  const compact: JsonObject = {
    status: result.status,
    blockNumber: result.blockNumber,
    totalGasUsed,
    gasUsed: result.gasUsed,
    perCallGas,
    errors,
  }

  return {
    summary,
    result:
      responseMode === 'full'
        ? {
            ...compact,
            raw: toJsonValue(result),
          }
        : compact,
    suggestions: buildSimulationSuggestions(result.status, errors.length),
  }
}

function buildSimulationSuggestions(
  status: string,
  errorCount: number,
): string[] {
  if (status === 'success' && errorCount === 0) return []

  return [
    'Use altitrace_trace_call for a hypothetical call trace with call hierarchy and state access details.',
    'If this is an already executed transaction, use altitrace_debug_transaction with the transaction hash.',
  ]
}
