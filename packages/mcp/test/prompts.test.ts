import { describe, expect, test } from 'bun:test'
import {
  buildDebugFailingTransactionPrompt,
  buildEffectiveTransactionCall,
  buildEstimateGasCostPrompt,
  buildSimulateTransactionBeforeSendingPrompt,
  buildTestWithStateOverridePrompt,
  buildTraceContractCallPrompt,
  estimateGasCostArgsSchema,
  simulateTransactionBeforeSendingArgsSchema,
  simulateTransactionBundleArgsSchema,
  testWithStateOverrideArgsSchema,
  traceContractCallArgsSchema,
} from '../src/prompts.js'

const ADDRESS = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
const OTHER_ADDRESS = '0x1234567890123456789012345678901234567890'
const SLOT =
  '0x0000000000000000000000000000000000000000000000000000000000000001'
const VALUE =
  '0x0000000000000000000000000000000000000000000000000000000000000064'

const CALL = {
  from: ADDRESS,
  to: OTHER_ADDRESS,
  data: '0x',
  value: '0x0',
}

describe('Altitrace prompts', () => {
  test('keeps simulate prompt flexible with call plus top-level overrides', () => {
    const args = {
      call: {
        from: ADDRESS,
        to: OTHER_ADDRESS,
        data: '0x',
      },
      from: OTHER_ADDRESS,
      value: '0x1',
      expectedOutcome: 'transfer succeeds',
    }

    expect(
      simulateTransactionBeforeSendingArgsSchema.safeParse(args).success,
    ).toBe(true)
    expect(buildEffectiveTransactionCall(args)).toEqual({
      from: OTHER_ADDRESS,
      to: OTHER_ADDRESS,
      data: '0x',
      value: '0x1',
    })

    const prompt = buildSimulateTransactionBeforeSendingPrompt(args)
    expect(prompt).toContain(
      '"from":"0x1234567890123456789012345678901234567890"',
    )
    expect(prompt).toContain('Unspecified call fields: gas')
    expect(prompt).toContain('ask for them instead of inventing')
  })

  test('keeps estimate gas prompt explicit about call/calls ambiguity', () => {
    expect(estimateGasCostArgsSchema.safeParse({ calls: [CALL] }).success).toBe(
      true,
    )

    const prompt = buildEstimateGasCostPrompt({
      call: CALL,
      calls: [CALL],
      compareAccessList: true,
    })

    expect(prompt).toContain('Request kind: ambiguous')
    expect(prompt).toContain('ensure exactly one of call or calls is present')
  })

  test('requires state overrides for the state override prompt', () => {
    expect(
      testWithStateOverrideArgsSchema.safeParse({
        call: CALL,
        stateOverrides: [
          {
            address: ADDRESS,
            storage: { [SLOT]: VALUE },
          },
        ],
      }).success,
    ).toBe(true)

    expect(
      testWithStateOverrideArgsSchema.safeParse({
        call: CALL,
        stateOverrides: [],
      }).success,
    ).toBe(false)

    expect(
      testWithStateOverrideArgsSchema.safeParse({
        call: CALL,
        blockOverrides: { number: '0x1234' },
      }).success,
    ).toBe(false)
  })

  test('aligns prompt schemas with tool-level call requirements', () => {
    expect(traceContractCallArgsSchema.safeParse({}).success).toBe(false)
    expect(traceContractCallArgsSchema.safeParse({ call: CALL }).success).toBe(
      true,
    )
    expect(
      simulateTransactionBundleArgsSchema.safeParse({ calls: [CALL] }).success,
    ).toBe(true)
  })

  test('debug prompt instructs use of responseMode and rawTruncation', () => {
    const prompt = buildDebugFailingTransactionPrompt({
      transactionHash:
        '0x1111111111111111111111111111111111111111111111111111111111111111',
    })

    expect(prompt).toContain('responseMode')
    expect(prompt).toContain('rawTruncation')
  })

  test('trace prompt instructs use of responseMode and rawTruncation', () => {
    const prompt = buildTraceContractCallPrompt({ call: CALL })

    expect(prompt).toContain('responseMode')
    expect(prompt).toContain('rawTruncation')
  })

  test('trace prompt omits absent optional fields rather than leaking null', () => {
    const prompt = buildTraceContractCallPrompt({ call: CALL })

    expect(prompt).not.toContain('State overrides: null')
    expect(prompt).not.toContain('Block overrides: null')
  })

  test('trace prompt serializes optional fields when present', () => {
    const prompt = buildTraceContractCallPrompt({
      call: CALL,
      blockOverrides: { number: '0x1' },
    })

    expect(prompt).toContain('Block overrides: {"number":"0x1"}')
  })

  test('state-override prompt omits absent blockOverrides without leaking null', () => {
    const prompt = buildTestWithStateOverridePrompt({
      call: CALL,
      stateOverrides: [
        {
          address: ADDRESS,
          storage: { [SLOT]: VALUE },
        },
      ],
    })

    expect(prompt).not.toContain('Block overrides: null')
  })
})
