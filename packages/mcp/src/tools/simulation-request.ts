import type {
  BlockOverrides,
  SimulationRequest,
  StateOverride,
  TransactionCall,
} from '@altitrace/sdk/types'

const BLOCK_TAGS = new Set(['latest', 'earliest', 'safe', 'finalized'])

export function buildSimulationRequest(input: {
  calls: TransactionCall[]
  block?: string | undefined
  validation?: boolean | undefined
  traceAssetChanges?: boolean | undefined
  traceTransfers?: boolean | undefined
  account?: string | undefined
  stateOverrides?: StateOverride[] | undefined
  blockOverrides?: BlockOverrides | undefined
}): SimulationRequest {
  const block = input.block || 'latest'
  const isBlockTag = BLOCK_TAGS.has(block)
  const hasOptions =
    input.stateOverrides !== undefined || input.blockOverrides !== undefined

  return {
    params: {
      calls: input.calls,
      validation: input.validation ?? true,
      traceAssetChanges: input.traceAssetChanges ?? false,
      traceTransfers: input.traceTransfers ?? false,
      account: input.account || null,
      blockNumber: isBlockTag ? null : block,
      blockTag: isBlockTag
        ? (block as 'latest' | 'earliest' | 'safe' | 'finalized')
        : null,
    },
    options: hasOptions
      ? {
          stateOverrides: input.stateOverrides || null,
          blockOverrides: input.blockOverrides || null,
        }
      : null,
  }
}
