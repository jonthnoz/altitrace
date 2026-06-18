import type { ExtendedAccessListResponse } from '@altitrace/sdk/types'
import type { JsonObject, JsonValue } from '../json.js'
import { toJsonValue } from '../json.js'
import type { ResponseMode } from '../types.js'

export function formatAccessListResult(
  result: ExtendedAccessListResponse,
  responseMode: ResponseMode,
): { summary: JsonObject; result: JsonValue; suggestions: string[] } {
  const status = result.isSuccess() ? 'success' : 'failed'
  const gasUsed = result.getTotalGasUsed().toString()
  const accountCount = result.getAccountCount()
  const storageSlotCount = result.getStorageSlotCount()

  const summary: JsonObject = {
    status,
    gasUsed,
    accountCount,
    storageSlotCount,
  }

  const compact: JsonObject = {
    status,
    gasUsed,
    accountCount,
    storageSlotCount,
    accessList: toJsonValue(result.accessList),
    accessListSummary: toJsonValue(result.getAccessListSummary()),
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
    suggestions:
      status === 'success'
        ? [
            'Compare simulation gas with and without this access list for optimization decisions.',
          ]
        : [],
  }
}
