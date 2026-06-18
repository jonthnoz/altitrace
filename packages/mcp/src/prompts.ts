import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod/v4'
import { assignDefined, stringifyJson } from './json.js'
import {
  addressSchema,
  blockOverridesSchema,
  blockReferenceSchema,
  bytesHexSchema,
  hashSchema,
  quantityHexSchema,
  simulationStateOverrideSchema,
  stateOverrideSchema,
  type TransactionCallInput,
  transactionCallSchema,
} from './schemas.js'

export const debugFailingTransactionArgsShape = {
  transactionHash: hashSchema,
  focus: z
    .enum(['revert-reason', 'gas', 'state-diff', 'events', 'full'])
    .optional(),
  includeOpcodeTrace: z.boolean().optional(),
} as const
export const debugFailingTransactionArgsSchema = z.object(
  debugFailingTransactionArgsShape,
)

export const simulateTransactionBeforeSendingArgsShape = {
  call: transactionCallSchema.optional(),
  from: addressSchema.optional(),
  to: addressSchema.optional(),
  data: bytesHexSchema.optional(),
  value: quantityHexSchema.optional(),
  gas: quantityHexSchema.optional(),
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  traceAssetChanges: z.boolean().optional(),
  traceTransfers: z.boolean().optional(),
  account: addressSchema.optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  expectedOutcome: z.string().optional(),
} as const
export const simulateTransactionBeforeSendingArgsSchema = z.object(
  simulateTransactionBeforeSendingArgsShape,
)

export const estimateGasCostArgsShape = {
  call: transactionCallSchema.optional(),
  calls: z.array(transactionCallSchema).min(1).optional(),
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  compareAccessList: z.boolean().optional(),
} as const
export const estimateGasCostArgsSchema = z.object(estimateGasCostArgsShape)

export const testWithStateOverrideArgsShape = {
  call: transactionCallSchema,
  stateOverrides: z.array(simulationStateOverrideSchema).min(1),
  block: blockReferenceSchema.optional(),
  blockOverrides: blockOverridesSchema.optional(),
  expectedOutcome: z.string().optional(),
} as const
export const testWithStateOverrideArgsSchema = z.object(
  testWithStateOverrideArgsShape,
)

export const traceContractCallArgsShape = {
  call: transactionCallSchema,
  block: blockReferenceSchema.optional(),
  stateOverrides: z.record(addressSchema, stateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  includeStateDiff: z.boolean().optional(),
  includeOpcodeTrace: z.boolean().optional(),
} as const
export const traceContractCallArgsSchema = z.object(traceContractCallArgsShape)

export const simulateTransactionBundleArgsShape = {
  calls: z.array(transactionCallSchema).min(1),
  block: blockReferenceSchema.optional(),
  validation: z.boolean().optional(),
  traceAssetChanges: z.boolean().optional(),
  traceTransfers: z.boolean().optional(),
  account: addressSchema.optional(),
  stateOverrides: z.array(simulationStateOverrideSchema).optional(),
  blockOverrides: blockOverridesSchema.optional(),
  expectedFlow: z.string().optional(),
} as const
export const simulateTransactionBundleArgsSchema = z.object(
  simulateTransactionBundleArgsShape,
)

export type DebugFailingTransactionArgs = z.infer<
  typeof debugFailingTransactionArgsSchema
>
export type SimulateTransactionBeforeSendingArgs = z.infer<
  typeof simulateTransactionBeforeSendingArgsSchema
>
export type EstimateGasCostArgs = z.infer<typeof estimateGasCostArgsSchema>
export type TestWithStateOverrideArgs = z.infer<
  typeof testWithStateOverrideArgsSchema
>
export type TraceContractCallArgs = z.infer<typeof traceContractCallArgsSchema>
export type SimulateTransactionBundleArgs = z.infer<
  typeof simulateTransactionBundleArgsSchema
>

const CALL_FIELD_NAMES = ['from', 'to', 'data', 'value', 'gas'] as const

function formatOptionalField(label: string, value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (Array.isArray(value) && value.length === 0) return null
  if (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value as Record<string, unknown>).length === 0
  ) {
    return null
  }
  return `${label}: ${stringifyJson(value)}.`
}

const isPromptLine = (line: string | null): line is string => line !== null

export function registerAltitracePrompts(server: McpServer): void {
  server.registerPrompt(
    'debug_failing_transaction',
    {
      title: 'Debug Failing Transaction',
      description:
        'Guide an agent through debugging an already executed transaction hash with Altitrace.',
      argsSchema: debugFailingTransactionArgsShape,
    },
    (args) => toUserPrompt(buildDebugFailingTransactionPrompt(args)),
  )

  server.registerPrompt(
    'simulate_transaction_before_sending',
    {
      title: 'Simulate Transaction Before Sending',
      description:
        'Guide an agent through simulating a transaction and checking expected behavior.',
      argsSchema: simulateTransactionBeforeSendingArgsShape,
    },
    (args) => toUserPrompt(buildSimulateTransactionBeforeSendingPrompt(args)),
  )

  server.registerPrompt(
    'estimate_gas_cost',
    {
      title: 'Estimate Gas Cost',
      description:
        'Guide an agent through estimating gas for one transaction or a bundle.',
      argsSchema: estimateGasCostArgsShape,
    },
    (args) => toUserPrompt(buildEstimateGasCostPrompt(args)),
  )

  server.registerPrompt(
    'test_with_state_override',
    {
      title: 'Test With State Override',
      description:
        'Guide an agent through testing a call with explicit state overrides.',
      argsSchema: testWithStateOverrideArgsShape,
    },
    (args) => toUserPrompt(buildTestWithStateOverridePrompt(args)),
  )

  server.registerPrompt(
    'trace_contract_call',
    {
      title: 'Trace Contract Call',
      description:
        'Guide an agent through tracing a hypothetical contract call.',
      argsSchema: traceContractCallArgsShape,
    },
    (args) => toUserPrompt(buildTraceContractCallPrompt(args)),
  )

  server.registerPrompt(
    'simulate_transaction_bundle',
    {
      title: 'Simulate Transaction Bundle',
      description:
        'Guide an agent through simulating one or more sequential transaction calls.',
      argsSchema: simulateTransactionBundleArgsShape,
    },
    (args) => toUserPrompt(buildSimulateTransactionBundlePrompt(args)),
  )
}

export function buildDebugFailingTransactionPrompt(
  args: DebugFailingTransactionArgs,
): string {
  return [
    `Debug historical transaction ${args.transactionHash} with Altitrace.`,
    `Focus: ${args.focus || 'full'}.`,
    `Opcode trace requested: ${args.includeOpcodeTrace ? 'yes' : 'no'}.`,
    '',
    'Use altitrace_debug_transaction with this transaction hash. Enable struct/opcode tracing only when the requested focus requires opcode-level detail.',
    'Identify the first failing call frame, revert/error reason, gas used, emitted logs, and touched accounts/storage.',
    'Final answer: separate observed trace facts from hypotheses, then list the smallest next checks or fixes.',
    "Use `responseMode: 'summary'` first; only escalate to `full` if the summary lacks the detail your `focus` requires.",
    'If raw output is included, read `rawTruncation` before reasoning about depth, logs, or prestate state — anything truncated cannot ground a definitive conclusion.',
  ].join('\n')
}

export function buildSimulateTransactionBeforeSendingPrompt(
  args: SimulateTransactionBeforeSendingArgs,
): string {
  const call = buildEffectiveTransactionCall(args)
  const unspecifiedFields = getUnspecifiedCallFields(call)
  const toolInput = {
    call,
    block: args.block,
    validation: args.validation,
    traceAssetChanges: args.traceAssetChanges,
    traceTransfers: args.traceTransfers,
    account: args.account,
    stateOverrides: args.stateOverrides,
    blockOverrides: args.blockOverrides,
  }

  return [
    'Simulate this transaction with Altitrace before it is sent.',
    `Normalized call: ${stringifyJson(call)}.`,
    `Unspecified call fields: ${unspecifiedFields.join(', ') || 'none'}.`,
    `Simulation options: ${stringifyJson(toolInput)}.`,
    `Expected outcome: ${args.expectedOutcome || 'not specified'}.`,
    '',
    'If required fields are still missing for the user intent, ask for them instead of inventing addresses, calldata, values, or gas limits.',
    'Once the call is sufficiently specified, call altitrace_simulate_transaction with the normalized call and options above.',
    'If only blockOverrides are being tested, this workflow is appropriate. Use test_with_state_override only when explicit stateOverrides are part of the scenario.',
    'Final answer: report success/revert status, gas used, decoded events, asset changes, and any mismatches against the expected outcome.',
  ].join('\n')
}

export function buildEstimateGasCostPrompt(args: EstimateGasCostArgs): string {
  const requestKind = getEstimateGasPromptRequestKind(args)
  const toolInput =
    requestKind === 'bundle'
      ? {
          calls: args.calls,
          block: args.block,
          validation: args.validation,
          stateOverrides: args.stateOverrides,
          blockOverrides: args.blockOverrides,
        }
      : {
          call: args.call,
          block: args.block,
          validation: args.validation,
          stateOverrides: args.stateOverrides,
          blockOverrides: args.blockOverrides,
        }

  return [
    'Estimate gas with Altitrace.',
    `Request kind: ${requestKind}.`,
    `Tool input candidate: ${stringifyJson(toolInput)}.`,
    `Compare access list: ${args.compareAccessList ? 'yes' : 'no'}.`,
    '',
    'Before calling a tool, ensure exactly one of call or calls is present. If both are present or both are missing, ask the user to choose one form.',
    'Use altitrace_estimate_gas for the gas estimate. For calls input, report total gas and per-call gas even when the bundle contains one call.',
    'If compareAccessList is true and the request kind is single, also call altitrace_generate_access_list for the same call.',
    'If execution fails or reverts, explain that the gas number is tied to failed execution and recommend tracing the failing call.',
  ].join('\n')
}

export function buildTestWithStateOverridePrompt(
  args: TestWithStateOverrideArgs,
): string {
  return [
    'Test this scenario with Altitrace state overrides.',
    `Call: ${stringifyJson(args.call)}.`,
    `State overrides: ${stringifyJson(args.stateOverrides)}.`,
    `Block: ${args.block || 'latest'}.`,
    formatOptionalField('Block overrides', args.blockOverrides),
    `Expected outcome: ${args.expectedOutcome || 'not specified'}.`,
    '',
    'This prompt is only for scenarios with explicit stateOverrides. If the user only wants blockOverrides, use simulate_transaction_before_sending or trace_contract_call instead.',
    'Call altitrace_simulate_transaction with the call, stateOverrides, and optional block/blockOverrides.',
    'If the behavior is surprising, call altitrace_trace_call with prestate tracing enabled to inspect touched state.',
    'Final answer: compare observed behavior against expected outcome and highlight which override likely changed execution.',
  ]
    .filter(isPromptLine)
    .join('\n')
}

export function buildTraceContractCallPrompt(
  args: TraceContractCallArgs,
): string {
  const tracers = {
    callTracer: true,
    prestateTracer: args.includeStateDiff || undefined,
    structLogger: args.includeOpcodeTrace || undefined,
  }

  return [
    'Trace this hypothetical contract call with Altitrace.',
    `Call: ${stringifyJson(args.call)}.`,
    `Block: ${args.block || 'latest'}.`,
    formatOptionalField('State overrides', args.stateOverrides),
    formatOptionalField('Block overrides', args.blockOverrides),
    `Tracer intent: ${stringifyJson(tracers)}.`,
    '',
    'Call altitrace_trace_call with call tracing enabled. Enable prestate tracing when state diff is requested. Enable struct logger only when opcode detail is requested.',
    'Summarize call hierarchy, failures, gas hotspots, logs, and touched state. Keep raw opcode details out of the final answer unless they explain the failure.',
    "Use `responseMode: 'summary'` first; only escalate to `full` if the summary lacks the detail your tracer intent requires.",
    'If raw output is included, read `rawTruncation` before reasoning about depth, logs, or prestate state — anything truncated cannot ground a definitive conclusion.',
  ]
    .filter(isPromptLine)
    .join('\n')
}

export function buildSimulateTransactionBundlePrompt(
  args: SimulateTransactionBundleArgs,
): string {
  const toolInput = {
    calls: args.calls,
    block: args.block,
    validation: args.validation,
    traceAssetChanges: args.traceAssetChanges,
    traceTransfers: args.traceTransfers,
    account: args.account,
    stateOverrides: args.stateOverrides,
    blockOverrides: args.blockOverrides,
  }

  return [
    'Simulate this sequential transaction bundle with Altitrace.',
    `Call count: ${args.calls.length}.`,
    `Tool input candidate: ${stringifyJson(toolInput)}.`,
    `Expected flow: ${args.expectedFlow || 'not specified'}.`,
    '',
    'Call altitrace_simulate_bundle. A one-call bundle is valid when the user intentionally chose bundle semantics.',
    'Report total status, total gas, per-call status/gas, events, and state or asset changes.',
    'If one call fails, identify whether the failure depends on prior calls. Recommend altitrace_trace_bundle when call hierarchy or cumulative state context is needed.',
  ].join('\n')
}

export function buildEffectiveTransactionCall(
  args: SimulateTransactionBeforeSendingArgs,
): TransactionCallInput {
  const call: TransactionCallInput = { ...(args.call || {}) }

  assignDefined(call, 'from', args.from)
  assignDefined(call, 'to', args.to)
  assignDefined(call, 'data', args.data)
  assignDefined(call, 'value', args.value)
  assignDefined(call, 'gas', args.gas)

  return call
}

function getEstimateGasPromptRequestKind(
  args: EstimateGasCostArgs,
): 'single' | 'bundle' | 'ambiguous' | 'missing' {
  if (args.call && args.calls) return 'ambiguous'
  if (args.calls) return 'bundle'
  if (args.call) return 'single'
  return 'missing'
}

function getUnspecifiedCallFields(call: TransactionCallInput): string[] {
  return CALL_FIELD_NAMES.filter(
    (field) => call[field] === undefined || call[field] === null,
  )
}

function toUserPrompt(text: string) {
  return {
    messages: [
      {
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text,
        },
      },
    ],
  }
}
