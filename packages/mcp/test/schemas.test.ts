import { describe, expect, test } from 'bun:test'
import { z } from 'zod/v4'
import {
  blockReferenceSchema,
  bytesHexSchema,
  estimateGasInputSchema,
  quantityHexSchema,
  simulationStateOverrideSchema,
  stateOverrideSchema,
  traceCallInputShape,
  transactionCallSchema,
} from '../src/schemas.js'

const ADDRESS = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
const SLOT =
  '0x0000000000000000000000000000000000000000000000000000000000000001'
const VALUE =
  '0x0000000000000000000000000000000000000000000000000000000000000064'

describe('MCP input schemas', () => {
  test('validates byte hex separately from quantity hex', () => {
    expect(bytesHexSchema.safeParse('0x').success).toBe(true)
    expect(bytesHexSchema.safeParse('0x1234').success).toBe(true)
    expect(bytesHexSchema.safeParse('0x123').success).toBe(false)

    expect(quantityHexSchema.safeParse('0x0').success).toBe(true)
    expect(quantityHexSchema.safeParse('0x').success).toBe(false)
  })

  test('accepts block tags and quantity block references only', () => {
    expect(blockReferenceSchema.safeParse('latest').success).toBe(true)
    expect(blockReferenceSchema.safeParse('0x1234').success).toBe(true)
    expect(blockReferenceSchema.safeParse('pending').success).toBe(false)
    expect(blockReferenceSchema.safeParse('1234').success).toBe(false)
  })

  test('validates transaction call shape', () => {
    expect(
      transactionCallSchema.safeParse({
        from: ADDRESS,
        to: ADDRESS,
        data: '0xa9059cbb',
        value: '0x0',
        gas: '0x5208',
      }).success,
    ).toBe(true)

    expect(
      transactionCallSchema.safeParse({
        from: ADDRESS,
        data: '0xabc',
      }).success,
    ).toBe(false)
  })

  test('requires address for simulation state override arrays', () => {
    expect(
      simulationStateOverrideSchema.safeParse({
        address: ADDRESS,
        storage: { [SLOT]: VALUE },
      }).success,
    ).toBe(true)

    expect(
      simulationStateOverrideSchema.safeParse({
        storage: { [SLOT]: VALUE },
      }).success,
    ).toBe(false)
  })

  test('rejects ambiguous storage override modes', () => {
    expect(
      stateOverrideSchema.safeParse({
        state: [{ slot: SLOT, value: VALUE }],
        storage: { [SLOT]: VALUE },
      }).success,
    ).toBe(false)

    expect(
      stateOverrideSchema.safeParse({
        storage: { [SLOT]: VALUE },
      }).success,
    ).toBe(true)
  })

  test('allows trace call state override records without inner addresses', () => {
    const schema = z.object(traceCallInputShape)
    const parsed = schema.safeParse({
      call: {
        from: ADDRESS,
        to: ADDRESS,
        data: '0x',
      },
      stateOverrides: {
        [ADDRESS]: {
          storage: { [SLOT]: VALUE },
        },
      },
    })

    expect(parsed.success).toBe(true)
  })

  test('requires exactly one estimate gas request form', () => {
    const call = {
      from: ADDRESS,
      to: ADDRESS,
      data: '0x',
    }

    expect(estimateGasInputSchema.safeParse({ call }).success).toBe(true)
    expect(estimateGasInputSchema.safeParse({ calls: [call] }).success).toBe(
      true,
    )
    expect(estimateGasInputSchema.safeParse({}).success).toBe(false)
    expect(
      estimateGasInputSchema.safeParse({
        call,
        calls: [call],
      }).success,
    ).toBe(false)
  })
})
