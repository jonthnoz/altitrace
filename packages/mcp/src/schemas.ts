import { z } from 'zod/v4'

export const responseModeSchema = z.enum(['summary', 'full']).default('summary')

export const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Expected a 20-byte EVM address')

export const hashSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, 'Expected a 32-byte transaction hash')

export const bytesHexSchema = z
  .string()
  .regex(
    /^0x(?:[a-fA-F0-9]{2})*$/,
    'Expected byte hex with 0x prefix and even length',
  )

export const quantityHexSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]+$/, 'Expected non-empty 0x-prefixed quantity hex')

export const blockReferenceSchema = z.union([
  z.enum(['latest', 'earliest', 'safe', 'finalized']),
  quantityHexSchema,
])

export const bytes32Schema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, 'Expected a 32-byte hex string')

const accessListItemSchema = z.object({
  address: addressSchema,
  storageKeys: z.array(bytes32Schema),
})

export const transactionCallSchema = z.object({
  from: addressSchema.nullish(),
  to: addressSchema.nullish(),
  data: bytesHexSchema.nullish(),
  value: quantityHexSchema.nullish(),
  gas: quantityHexSchema.nullish(),
  accessList: z.array(accessListItemSchema).nullish(),
})

const storageSlotSchema = z.object({
  slot: bytes32Schema,
  value: bytes32Schema,
})

const baseStateOverrideSchema = z
  .object({
    address: addressSchema.nullish(),
    balance: quantityHexSchema.nullish(),
    code: bytesHexSchema.nullish(),
    movePrecompileToAddress: addressSchema.nullish(),
    nonce: z.number().int().nonnegative().nullish(),
    state: z.array(storageSlotSchema).nullish(),
    stateDiff: z.record(bytes32Schema, bytes32Schema).nullish(),
    storage: z.record(bytes32Schema, bytes32Schema).nullish(),
  })
  .superRefine((value, context) => {
    const storageModes = [value.state, value.stateDiff, value.storage].filter(
      (mode) => mode !== undefined && mode !== null,
    )

    if (storageModes.length > 1) {
      context.addIssue({
        code: 'custom',
        message:
          'Use only one storage override mode: state, stateDiff, or storage.',
      })
    }
  })

export const stateOverrideSchema = baseStateOverrideSchema.describe(
  'Account state override. Use exactly one storage mode at a time: state (full slot/value array), stateDiff (sparse delta), or storage (full key/value map). Mixing modes is rejected at validation time.',
)

export const simulationStateOverrideSchema = baseStateOverrideSchema
  .safeExtend({
    address: addressSchema,
  })
  .describe(
    'Account state override for the simulation array form. address is required because simulation overrides are stored as a list, not a record. Use exactly one storage mode at a time: state, stateDiff, or storage.',
  )

export const blockOverridesSchema = z.object({
  baseFee: quantityHexSchema.nullish(),
  blockHash: z.record(z.string(), bytes32Schema).nullish(),
  coinbase: addressSchema.nullish(),
  difficulty: quantityHexSchema.nullish(),
  gasLimit: z.number().int().positive().nullish(),
  number: quantityHexSchema.nullish(),
  random: bytes32Schema.nullish(),
  time: z.number().int().nonnegative().nullish(),
})

export const tracerOptionsSchema = z.object({
  callTracer: z.boolean().optional(),
  prestateTracer: z.boolean().optional(),
  structLogger: z.boolean().optional(),
  fourByteTracer: z.boolean().optional(),
})

export const traceOutputOptionsShape = {
  responseMode: responseModeSchema.optional(),
  maxCallDepth: z.number().int().nonnegative().max(64).optional(),
  maxLogs: z
    .number()
    .int()
    .nonnegative()
    .max(1_000)
    .optional()
    .describe('Max log entries returned per frame and at top-level.'),
  maxStructLogs: z.number().int().nonnegative().max(25_000).optional(),
  maxPrestateAccounts: z
    .number()
    .int()
    .nonnegative()
    .max(500)
    .optional()
    .describe(
      'Cap on prestate accounts in raw output. Excess accounts are dropped; truncation is reported via rawTruncation.prestateTracer.',
    ),
  maxPrestateStorageSlots: z
    .number()
    .int()
    .nonnegative()
    .max(2_000)
    .optional()
    .describe(
      'Cap on storage entries per prestate account. Excess slots are dropped; truncation is reported via rawTruncation.prestateTracer.',
    ),
  includeRaw: z.boolean().optional(),
} as const

export const simulateTransactionInputShape = {
  call: transactionCallSchema,
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  traceAssetChanges: z.boolean().optional(),
  traceTransfers: z.boolean().optional(),
  account: addressSchema.optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  responseMode: responseModeSchema.optional(),
} as const
export const simulateTransactionInputSchema = z.object(
  simulateTransactionInputShape,
)

export const estimateGasInputShape = {
  call: transactionCallSchema.optional(),
  calls: z.array(transactionCallSchema).min(1).optional(),
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  responseMode: responseModeSchema.optional(),
} as const

export const estimateGasInputSchema = z
  .object(estimateGasInputShape)
  .superRefine((value, context) => {
    if ((value.call === undefined) === (value.calls === undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['call'],
        message: 'Provide exactly one of "call" or "calls".',
      })
    }
  })
  .describe(
    'Gas estimation input. Provide exactly one of call (single estimate) or calls (sequential bundle). Providing both or neither is rejected at validation time.',
  )

export const debugTransactionInputShape = {
  transactionHash: hashSchema,
  tracers: tracerOptionsSchema.optional(),
  ...traceOutputOptionsShape,
} as const
export const debugTransactionInputSchema = z.object(debugTransactionInputShape)

export const traceCallInputShape = {
  call: transactionCallSchema,
  block: z
    .union([blockReferenceSchema, z.number().int().nonnegative()])
    .optional(),
  stateOverrides: z.record(addressSchema, stateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  tracers: tracerOptionsSchema.optional(),
  ...traceOutputOptionsShape,
} as const
export const traceCallInputSchema = z.object(traceCallInputShape)

const txIndexSchema = z.union([
  z.literal('-1'),
  z.object({ Index: z.number().int().nonnegative() }),
])

export const bundleSchema = z.object({
  transactions: z.array(transactionCallSchema).min(1),
  blockOverrides: blockOverridesSchema.nullish(),
})

export const stateContextSchema = z.object({
  block: blockReferenceSchema.optional(),
  txIndex: txIndexSchema.optional(),
})

export const simulateBundleInputShape = {
  calls: z.array(transactionCallSchema).min(1),
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  traceAssetChanges: z.boolean().optional(),
  traceTransfers: z.boolean().optional(),
  account: addressSchema.optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  responseMode: responseModeSchema.optional(),
} as const
export const simulateBundleInputSchema = z.object(simulateBundleInputShape)

export const traceBundleInputShape = {
  bundles: z.array(bundleSchema).min(1),
  stateContext: stateContextSchema.optional(),
  tracers: tracerOptionsSchema.optional(),
  ...traceOutputOptionsShape,
} as const
export const traceBundleInputSchema = z.object(traceBundleInputShape)

export const accessListInputShape = {
  call: transactionCallSchema,
  block: z
    .union([blockReferenceSchema, z.number().int().nonnegative()])
    .optional(),
  responseMode: responseModeSchema.optional(),
} as const
export const accessListInputSchema = z.object(accessListInputShape)

export const searchInputShape = {
  query: z.string().min(1),
} as const

export const fetchInputShape = {
  id: z.string().min(1),
} as const

export const mcpResponseOutputSchema = z.object({
  ok: z.boolean(),
  operation: z.string(),
  summary: z.record(z.string(), z.unknown()),
  result: z.unknown().nullable(),
  diagnostics: z.object({
    errors: z.array(
      z.object({
        code: z.string().optional(),
        message: z.string(),
        reason: z.string().optional(),
        contractAddress: z.string().optional(),
      }),
    ),
    suggestions: z.array(z.string()),
  }),
  metadata: z.object({
    baseUrl: z.string(),
    executionTimeMs: z.number().optional(),
    responseMode: z.enum(['summary', 'full']),
  }),
})

export type TransactionCallInput = z.infer<typeof transactionCallSchema>
export type StateOverrideInput = z.infer<typeof stateOverrideSchema>
export type BlockOverridesInput = z.infer<typeof blockOverridesSchema>
export type TracerOptionsInput = z.infer<typeof tracerOptionsSchema>
