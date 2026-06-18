import type {
  BlockOverrides,
  Bundle,
  StateContext,
  StateOverride,
  TransactionCall,
} from '@altitrace/sdk/types'
import { assignDefined } from './json.js'

interface AccessListItemInput {
  address: string
  storageKeys: string[]
}

interface TransactionCallInput {
  from?: string | null | undefined
  to?: string | null | undefined
  data?: string | null | undefined
  value?: string | null | undefined
  gas?: string | null | undefined
  accessList?: AccessListItemInput[] | null | undefined
}

interface StorageSlotInput {
  slot: string
  value: string
}

interface StateOverrideInput {
  address?: string | null | undefined
  balance?: string | null | undefined
  code?: string | null | undefined
  movePrecompileToAddress?: string | null | undefined
  nonce?: number | null | undefined
  state?: StorageSlotInput[] | null | undefined
  stateDiff?: Record<string, string> | null | undefined
  storage?: Record<string, string> | null | undefined
}

interface BlockOverridesInput {
  baseFee?: string | null | undefined
  blockHash?: Record<string, string> | null | undefined
  coinbase?: string | null | undefined
  difficulty?: string | null | undefined
  gasLimit?: number | null | undefined
  number?: string | null | undefined
  random?: string | null | undefined
  time?: number | null | undefined
}

interface BundleInput {
  transactions: TransactionCallInput[]
  blockOverrides?: BlockOverridesInput | null | undefined
}

interface StateContextInput {
  block?: string | undefined
  txIndex?: '-1' | { Index: number } | undefined
}

export function toSdkTransactionCall(
  input: TransactionCallInput,
): TransactionCall {
  const output: TransactionCall = {}

  assignDefined(output, 'from', input.from)
  assignDefined(output, 'to', input.to)
  assignDefined(output, 'data', input.data)
  assignDefined(output, 'value', input.value)
  assignDefined(output, 'gas', input.gas)
  assignDefined(output, 'accessList', input.accessList)

  return output
}

export function toSdkSimulationStateOverrides(
  input: StateOverrideInput[] | undefined,
): StateOverride[] | undefined {
  if (!input) return undefined
  return input.map(toSdkSimulationStateOverride)
}

export function toSdkSimulationStateOverride(
  input: StateOverrideInput,
): StateOverride {
  const output: StateOverride = {}

  assignDefined(output, 'address', input.address)
  assignDefined(output, 'balance', input.balance)
  assignDefined(output, 'code', input.code)
  assignDefined(
    output,
    'movePrecompileToAddress',
    input.movePrecompileToAddress,
  )
  assignDefined(output, 'nonce', input.nonce)
  assignDefined(
    output,
    'state',
    input.state || mapStorageToState(input.storage),
  )
  assignDefined(output, 'stateDiff', input.stateDiff)

  return output
}

export function toSdkTraceStateOverride(
  input: StateOverrideInput,
): StateOverride {
  const output: StateOverride = {}

  assignDefined(output, 'address', input.address)
  assignDefined(output, 'balance', input.balance)
  assignDefined(output, 'code', input.code)
  assignDefined(
    output,
    'movePrecompileToAddress',
    input.movePrecompileToAddress,
  )
  assignDefined(output, 'nonce', input.nonce)
  assignDefined(output, 'state', input.state)
  assignDefined(output, 'stateDiff', input.stateDiff)
  assignDefined(output, 'storage', input.storage)

  return output
}

export function toSdkTraceStateOverrideRecord(
  input: Record<string, StateOverrideInput> | undefined,
): Record<string, StateOverride> | undefined {
  if (!input) return undefined

  const output: Record<string, StateOverride> = {}
  for (const [address, override] of Object.entries(input)) {
    output[address] = toSdkTraceStateOverride(override)
  }

  return output
}

export function toSdkBlockOverrides(
  input: BlockOverridesInput | undefined,
): BlockOverrides | undefined {
  if (!input) return undefined

  const output: BlockOverrides = {}
  assignDefined(output, 'baseFee', input.baseFee)
  assignDefined(output, 'blockHash', input.blockHash)
  assignDefined(output, 'coinbase', input.coinbase)
  assignDefined(output, 'difficulty', input.difficulty)
  assignDefined(output, 'gasLimit', input.gasLimit)
  assignDefined(output, 'number', input.number)
  assignDefined(output, 'random', input.random)
  assignDefined(output, 'time', input.time)

  return output
}

export function toSdkBundles(input: BundleInput[]): Bundle[] {
  return input.map((bundle) => {
    const output: Bundle = {
      transactions: bundle.transactions.map(toSdkTransactionCall),
    }

    const blockOverrides = toSdkBlockOverrides(
      bundle.blockOverrides || undefined,
    )
    if (blockOverrides) {
      output.blockOverrides = blockOverrides
    }

    return output
  })
}

export function toSdkStateContext(
  input: StateContextInput | undefined,
): StateContext | undefined {
  if (!input) return undefined

  const output: StateContext = {}
  assignDefined(output, 'block', input.block)
  assignDefined(output, 'txIndex', input.txIndex)
  return output
}

function mapStorageToState(
  storage: Record<string, string> | null | undefined,
): StorageSlotInput[] | undefined {
  if (!storage) return undefined

  return Object.entries(storage).map(([slot, value]) => ({
    slot,
    value,
  }))
}
