import type {
  AccountState,
  CallFrame,
  ExtendedAccessListResponse,
  ExtendedSimulationResult,
  ExtendedTracerResponse,
  LogEntry,
  PrestateDefaultMode,
  PrestateDiffMode,
} from '@altitrace/sdk/types'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { AltitraceMcpConfig } from '../src/config.js'

export const ADDRESS = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
export const OTHER_ADDRESS = '0x1234567890123456789012345678901234567890'
export const SLOT =
  '0x0000000000000000000000000000000000000000000000000000000000000001'
export const VALUE =
  '0x0000000000000000000000000000000000000000000000000000000000000064'
export const TX_HASH =
  '0xbc4a51bbcbe7550446c151d0d53ee14d5318188e2af1726e28a481b075fc7b4c'

export const CALL = {
  from: ADDRESS,
  to: OTHER_ADDRESS,
  data: '0x',
}

export const CONFIG: AltitraceMcpConfig = {
  name: 'altitrace',
  version: '0.1.0',
  baseUrl: 'http://127.0.0.1:8080/v1',
  timeoutMs: 60_000,
  debug: false,
  port: 8787,
  host: '127.0.0.1',
  maxRequestBodySize: '2mb',
  environment: 'test',
  allowedOrigins: ['*'],
  allowedHosts: null,
  rateLimitMax: 100,
  rateLimitWindowMs: 60_000,
  trustProxy: false,
}

export function createSimulationResult(
  callCount: number,
  status: 'success' | 'reverted' = 'success',
): ExtendedSimulationResult {
  const calls = Array.from({ length: callCount }, (_, index) => ({
    callIndex: index,
    error:
      status === 'success'
        ? null
        : {
            errorType: 'execution-reverted',
            reason: 'execution reverted',
            message: 'execution reverted',
            contractAddress: OTHER_ADDRESS,
          },
    gasUsed: '0x5208',
    logs: [],
    returnData: '0x',
    status: status === 'success' ? ('success' as const) : ('reverted' as const),
  }))

  return {
    assetChanges: [],
    blockGasUsed: '0x5208',
    blockNumber: '0x1234',
    calls,
    gasUsed: '0x5208',
    simulationId: 'sim-test',
    status,
    isSuccess: () => status === 'success',
    isFailed: () => status !== 'success',
    getTotalGasUsed: () => BigInt(21_000 * callCount),
    getCallGasUsed: (callIndex: number) => (calls[callIndex] ? 21_000n : 0n),
    getErrors: () => calls.flatMap((call) => (call.error ? [call.error] : [])),
    getAssetChangesSummary: () => [],
    getLogCount: () => 0,
    getDecodedEvents: () => [],
  }
}

export function createTraceResult(input?: {
  success?: boolean
  logCount?: number
  childDepth?: number
  structLogCount?: number
  prestateAccountCount?: number
  prestateStorageSlotCount?: number
  prestateDiffMode?: boolean
}): ExtendedTracerResponse {
  const success = input?.success ?? true
  const logs = Array.from({ length: input?.logCount ?? 0 }, (_, index) =>
    createLogEntry(index),
  )
  const rootCall = createCallFrame(logs, input?.childDepth ?? 0, success)
  const structLogCount = input?.structLogCount ?? 0
  const structLogger =
    structLogCount > 0
      ? {
          totalGas: structLogCount,
          totalOpcodes: structLogCount,
          structLogs: Array.from({ length: structLogCount }, (_, index) => ({
            depth: 1,
            gas: 1_000,
            gasCost: 1,
            op: 'PUSH1',
            pc: index,
          })),
        }
      : null

  const prestateAccountCount = input?.prestateAccountCount ?? 0
  const prestateStorageSlotCount = input?.prestateStorageSlotCount ?? 0
  let prestateTracer: PrestateDefaultMode | PrestateDiffMode | null = null
  if (prestateAccountCount > 0) {
    if (input?.prestateDiffMode) {
      prestateTracer = {
        pre: createPrestateAccounts(
          prestateAccountCount,
          prestateStorageSlotCount,
        ),
        post: createPrestateAccounts(
          prestateAccountCount,
          prestateStorageSlotCount,
        ),
      }
    } else {
      prestateTracer = createPrestateAccounts(
        prestateAccountCount,
        prestateStorageSlotCount,
      )
    }
  }

  return {
    callTracer: {
      rootCall,
      maxDepth: input?.childDepth ?? 0,
      totalCalls: 1 + (input?.childDepth ?? 0),
    },
    prestateTracer,
    structLogger,
    receipt: null,
    isSuccess: () => success,
    isFailed: () => !success,
    getTotalGasUsed: () => 21_000n,
    getErrors: () => (success ? [] : ['execution reverted']),
    getAllLogs: () => logs,
    getCallCount: () => 1 + (input?.childDepth ?? 0),
    getMaxDepth: () => input?.childDepth ?? 0,
    getAccessedAccounts: () => [ADDRESS, OTHER_ADDRESS],
    getAccessedStorageSlots: () => [{ address: OTHER_ADDRESS, slot: SLOT }],
    getFunctionSignatures: () => [],
  }
}

function createPrestateAccounts(
  accountCount: number,
  storageSlotCount: number,
): PrestateDefaultMode {
  const accounts: PrestateDefaultMode = {}
  for (let i = 0; i < accountCount; i += 1) {
    accounts[`0x${i.toString(16).padStart(40, '0')}`] = createAccountState(
      i,
      storageSlotCount,
    )
  }
  return accounts
}

function createAccountState(
  accountIndex: number,
  storageSlotCount: number,
): AccountState {
  const storage: { [key: string]: string } = {}
  for (let s = 0; s < storageSlotCount; s += 1) {
    storage[`0x${s.toString(16).padStart(64, '0')}`] =
      `0x${(s + 1).toString(16).padStart(64, '0')}`
  }
  return {
    balance: `0x${(accountIndex + 1).toString(16)}`,
    nonce: accountIndex,
    code: null,
    storage,
  }
}

export function createAccessListResult(): ExtendedAccessListResponse {
  const accessList = [
    {
      address: OTHER_ADDRESS,
      storageKeys: [SLOT, VALUE],
    },
  ]

  return {
    accessList,
    gasUsed: '0x5208',
    isSuccess: () => true,
    isFailed: () => false,
    getTotalGasUsed: () => 21_000n,
    getAccountCount: () => accessList.length,
    getStorageSlotCount: () => 2,
    getAccessListSummary: () =>
      accessList.map((item) => ({
        address: item.address,
        storageSlotCount: item.storageKeys.length,
        storageSlots: item.storageKeys,
      })),
    hasAccount: (address: string) =>
      accessList.some((item) => item.address === address),
    getAccountStorageSlots: (address: string) =>
      accessList.find((item) => item.address === address)?.storageKeys || [],
  }
}

export function getStructuredContent(
  response: CallToolResult,
): Record<string, unknown> {
  if (!response.structuredContent) {
    throw new Error('Missing structuredContent')
  }

  return response.structuredContent
}

export function getSummary(
  structuredContent: Record<string, unknown>,
): Record<string, unknown> {
  return getRecord(structuredContent, 'summary')
}

export function getResult(
  structuredContent: Record<string, unknown>,
): Record<string, unknown> {
  return getRecord(structuredContent, 'result')
}

export function getResultList(
  structuredContent: Record<string, unknown>,
): unknown[] {
  const value = structuredContent.result

  if (!Array.isArray(value)) {
    throw new Error('Missing result list')
  }

  return value
}

export function getDiagnostics(
  structuredContent: Record<string, unknown>,
): Record<string, unknown> {
  return getRecord(structuredContent, 'diagnostics')
}

function getRecord(
  input: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = input[key]

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Missing ${key}`)
  }

  return value as Record<string, unknown>
}

function createLogEntry(index: number): LogEntry {
  return {
    address: OTHER_ADDRESS,
    data: `0x${index.toString(16).padStart(2, '0')}`,
    topics: [],
  }
}

function createCallFrame(
  logs: LogEntry[],
  childDepth: number,
  success: boolean,
  currentDepth = 0,
): CallFrame {
  return {
    callType: 'CALL',
    calls:
      childDepth > 0
        ? [createCallFrame([], childDepth - 1, success, currentDepth + 1)]
        : [],
    depth: currentDepth,
    error: success ? null : 'execution reverted',
    from: ADDRESS,
    gas: '0x7a120',
    gasUsed: '0x5208',
    input: '0x',
    logs,
    output: '0x',
    revertReason: success ? null : 'execution reverted',
    reverted: !success,
    to: OTHER_ADDRESS,
    value: '0x0',
  }
}
