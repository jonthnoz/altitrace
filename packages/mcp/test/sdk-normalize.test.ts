import { describe, expect, test } from 'bun:test'
import {
  toSdkBlockOverrides,
  toSdkBundles,
  toSdkSimulationStateOverride,
  toSdkTraceStateOverrideRecord,
  toSdkTransactionCall,
} from '../src/sdk-normalize.js'
import { buildSimulationRequest } from '../src/tools/simulation-request.js'

const ADDRESS = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
const SLOT =
  '0x0000000000000000000000000000000000000000000000000000000000000001'
const VALUE =
  '0x0000000000000000000000000000000000000000000000000000000000000064'

describe('SDK normalization', () => {
  test('normalizes transaction calls without changing provided fields', () => {
    expect(
      toSdkTransactionCall({
        from: ADDRESS,
        to: ADDRESS,
        data: '0x',
        value: '0x0',
      }),
    ).toEqual({
      from: ADDRESS,
      to: ADDRESS,
      data: '0x',
      value: '0x0',
    })
  })

  test('maps ergonomic storage overrides to SDK state slots', () => {
    expect(
      toSdkSimulationStateOverride({
        address: ADDRESS,
        storage: { [SLOT]: VALUE },
      }),
    ).toEqual({
      address: ADDRESS,
      state: [{ slot: SLOT, value: VALUE }],
    })
  })

  test('keeps trace state override records keyed by account address', () => {
    expect(
      toSdkTraceStateOverrideRecord({
        [ADDRESS]: {
          balance: '0x1',
          storage: { [SLOT]: VALUE },
        },
      }),
    ).toEqual({
      [ADDRESS]: {
        balance: '0x1',
        storage: { [SLOT]: VALUE },
      },
    })
  })

  test('normalizes block overrides and bundles', () => {
    expect(
      toSdkBlockOverrides({
        number: '0x1234',
        time: 1_700_000_000,
      }),
    ).toEqual({
      number: '0x1234',
      time: 1_700_000_000,
    })

    expect(
      toSdkBundles([
        {
          transactions: [{ from: ADDRESS, to: ADDRESS, data: '0x' }],
          blockOverrides: { number: '0x1234' },
        },
      ]),
    ).toEqual([
      {
        transactions: [{ from: ADDRESS, to: ADDRESS, data: '0x' }],
        blockOverrides: { number: '0x1234' },
      },
    ])
  })

  test('builds SDK simulation request block context and options', () => {
    expect(
      buildSimulationRequest({
        calls: [{ from: ADDRESS, to: ADDRESS, data: '0x' }],
        block: 'latest',
      }),
    ).toEqual({
      params: {
        calls: [{ from: ADDRESS, to: ADDRESS, data: '0x' }],
        validation: true,
        traceAssetChanges: false,
        traceTransfers: false,
        account: null,
        blockNumber: null,
        blockTag: 'latest',
      },
      options: null,
    })

    expect(
      buildSimulationRequest({
        calls: [{ from: ADDRESS, to: ADDRESS, data: '0x' }],
        block: '0x1234',
        stateOverrides: [
          { address: ADDRESS, state: [{ slot: SLOT, value: VALUE }] },
        ],
      }).params.blockNumber,
    ).toBe('0x1234')
  })
})
