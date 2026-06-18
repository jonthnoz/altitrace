import { describe, expect, test } from 'bun:test'
import { AltitraceClient } from '../src/client/altitrace-client'

const ADDRESS = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
const OTHER_ADDRESS = '0x1234567890123456789012345678901234567890'
const SLOT =
  '0x0000000000000000000000000000000000000000000000000000000000000001'
const VALUE =
  '0x0000000000000000000000000000000000000000000000000000000000000064'

describe('AltitraceClient', () => {
  test('passes state and block overrides through direct traceCall', async () => {
    const { client, requests } = createClientWithCapturedRequests()

    await client.traceCall(
      {
        from: ADDRESS,
        to: OTHER_ADDRESS,
        data: '0x',
      },
      {
        block: '0x1234',
        stateOverrides: {
          [ADDRESS]: {
            storage: { [SLOT]: VALUE },
          },
        },
        blockOverrides: {
          number: '0x1234',
        },
        callTracer: true,
      },
    )

    expect(requests).toEqual([
      {
        call: {
          from: ADDRESS,
          to: OTHER_ADDRESS,
          data: '0x',
        },
        block: '0x1234',
        tracerConfig: {
          callTracer: {
            onlyTopCall: false,
            withLogs: true,
          },
        },
        stateOverrides: {
          [ADDRESS]: {
            storage: { [SLOT]: VALUE },
          },
        },
        blockOverrides: {
          number: '0x1234',
        },
      },
    ])
  })

  test('honors explicit `false` as opt-out for callTracer', async () => {
    const { client, requests } = createClientWithCapturedRequests()

    await client.traceCall(
      { from: ADDRESS, to: OTHER_ADDRESS, data: '0x' },
      { callTracer: false, prestateTracer: true },
    )

    expect(requests).toMatchObject([
      {
        tracerConfig: {
          callTracer: null,
          prestateTracer: {
            diffMode: true,
            disableCode: false,
            disableStorage: false,
          },
        },
      },
    ])
  })

  test('honors explicit `false` for prestateTracer, structLogger, and 4byte', async () => {
    const { client, requests } = createClientWithCapturedRequests()

    await client.traceCall(
      { from: ADDRESS, to: OTHER_ADDRESS, data: '0x' },
      { prestateTracer: false, structLogger: false, fourByteTracer: false },
    )

    expect(requests).toMatchObject([
      {
        tracerConfig: {
          prestateTracer: null,
          structLogger: null,
          '4byteTracer': false,
        },
      },
    ])
  })

  test('empty options falls back to DEFAULT_TRACERS unchanged', async () => {
    const { client, requests } = createClientWithCapturedRequests()

    await client.traceCall({ from: ADDRESS, to: OTHER_ADDRESS, data: '0x' }, {})

    expect(requests).toMatchObject([
      {
        tracerConfig: {
          callTracer: { onlyTopCall: false, withLogs: true },
          '4byteTracer': false,
          prestateTracer: null,
          structLogger: null,
        },
      },
    ])
  })

  test('surfaces viem receipt-fetch errors via receiptError', async () => {
    const TX_HASH =
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd'
    const viemClient = {
      getTransactionReceipt: async (_args: { hash: `0x${string}` }) => {
        throw new Error('rpc unreachable')
      },
    }
    const { client } = createClientWithCapturedRequests({ viemClient })

    const result = await client
      .trace()
      .transaction(TX_HASH)
      .withReceipt()
      .execute()

    expect(result.receiptError).toBe('rpc unreachable')
    expect(result.enhancedReceipt).toBeUndefined()
    expect(result.receipt).toBeNull()
  })

  test('successful withReceipt() puts viem-shape on enhancedReceipt, not receipt', async () => {
    const TX_HASH =
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd'
    const viemClient = createViemReceiptMock('success')
    const { client } = createClientWithCapturedRequests({ viemClient })

    const result = await client
      .trace()
      .transaction(TX_HASH)
      .withReceipt()
      .execute()

    expect(result.enhancedReceipt?.status).toBe('success')
    expect(result.enhancedReceipt?.blockNumber).toBe(123n)
    expect(result.receipt).toBeNull()
    expect(result.receiptError).toBeUndefined()
    expect(result.isSuccess()).toBe(true)
  })

  test('reverted withReceipt() — regression test against viem-shape leaking into isSuccess', async () => {
    // Old bug: assigning viem-shape (status: 'success' | 'reverted') into
    // `receipt` made isSuccess() return the string 'reverted', which is
    // truthy — so reverted txs were misclassified as success at every
    // `isSuccess() ? 'success' : 'failed'` call site. Fix: viem-shape lives
    // on `enhancedReceipt`; isSuccess() now ignores it and falls through to
    // callTracer/structLogger.
    const TX_HASH =
      '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd'
    const viemClient = createViemReceiptMock('reverted')
    const { client } = createClientWithCapturedRequests({
      viemClient,
      traceData: {
        callTracer: {
          rootCall: {
            callType: 'CALL',
            from: ADDRESS,
            to: OTHER_ADDRESS,
            gas: '0x7a120',
            gasUsed: '0x5208',
            input: '0x',
            output: '0x',
            depth: 0,
            value: '0x0',
            reverted: true,
            error: 'execution reverted',
            revertReason: 'execution reverted',
            calls: [],
            logs: [],
          },
          maxDepth: 0,
          totalCalls: 1,
        },
        prestateTracer: null,
        structLogger: null,
        '4byteTracer': null,
        receipt: null,
      },
    })

    const result = await client
      .trace()
      .transaction(TX_HASH)
      .withReceipt()
      .execute()

    expect(result.enhancedReceipt?.status).toBe('reverted')
    expect(result.isSuccess()).toBe(false)
    expect(result.isFailed()).toBe(true)
  })

  test('normalizes numeric traceCall blocks to hex quantities', async () => {
    const { client, requests } = createClientWithCapturedRequests()

    await client.traceCall(
      { from: ADDRESS, to: OTHER_ADDRESS, data: '0x' },
      {
        block: 123,
      },
    )

    await client.traceCall(
      { from: ADDRESS, to: OTHER_ADDRESS, data: '0x' },
      {
        block: 0,
      },
    )

    expect(requests).toMatchObject([{ block: '0x7b' }, { block: '0x0' }])
  })

  test('simulateBatch returns a non-negative integer totalExecutionTime', async () => {
    const { client } = createClientWithCapturedRequests()

    const result = await client.simulateBatch({
      simulations: [
        {
          params: {
            calls: [{ from: ADDRESS, to: OTHER_ADDRESS, data: '0x' }],
            validation: true,
            traceAssetChanges: false,
            traceTransfers: false,
          },
          options: null,
        },
      ],
    })

    expect(typeof result.totalExecutionTime).toBe('number')
    expect(Number.isInteger(result.totalExecutionTime)).toBe(true)
    expect(result.totalExecutionTime).toBeGreaterThanOrEqual(0)
  })
})

function createClientWithCapturedRequests(opts?: {
  viemClient?: unknown
  traceData?: Record<string, unknown>
}): {
  client: AltitraceClient
  requests: unknown[]
} {
  const requests: unknown[] = []
  const fetchMock = Object.assign(
    async (url: string | URL | Request, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)))

      const urlString =
        typeof url === 'string'
          ? url
          : url instanceof URL
            ? url.toString()
            : url.url
      const isSimulate =
        urlString.includes('/simulate') && !urlString.includes('/trace')

      const data = isSimulate
        ? {
            simulationId: 'sim-test',
            blockNumber: '0x1',
            status: 'success',
            calls: [],
            gasUsed: '0x0',
            blockGasUsed: '0x0',
          }
        : (opts?.traceData ?? {
            callTracer: null,
            prestateTracer: null,
            structLogger: null,
            '4byteTracer': null,
            receipt: null,
          })

      return new Response(
        JSON.stringify({
          success: true,
          data,
          error: null,
          metadata: {
            requestId: 'req-test',
            timestamp: '2026-05-02T00:00:00.000Z',
          },
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      )
    },
    {
      preconnect: (
        _url: string | URL,
        _options?: {
          dns?: boolean
          tcp?: boolean
          http?: boolean
          https?: boolean
        },
      ) => {},
    },
  )
  const client = new AltitraceClient({
    baseUrl: 'http://127.0.0.1:8080/v1',
    fetch: fetchMock,
    viemClient: opts?.viemClient,
  })

  return { client, requests }
}

/**
 * Minimal viem-shape receipt mock for `withReceipt()` tests.
 * `getTransactionReceipt` returns the viem-shape `'success' | 'reverted'`
 * status; `getBlock` returns minimal block data so `fetchTransactionReceipt`
 * doesn't hit the catch.
 */
function createViemReceiptMock(status: 'success' | 'reverted') {
  return {
    getTransactionReceipt: async (_args: { hash: `0x${string}` }) => ({
      transactionHash:
        '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd',
      blockNumber: 123n,
      blockHash:
        '0x1111111111111111111111111111111111111111111111111111111111111111',
      transactionIndex: 0,
      gasUsed: 21_000n,
      effectiveGasPrice: 1_000_000_000n,
      status,
      contractAddress: null,
    }),
    getBlock: async (_args: { blockNumber: bigint }) => ({
      gasUsed: 100_000n,
      gasLimit: 30_000_000n,
      baseFeePerGas: 1_000_000_000n,
    }),
  }
}
