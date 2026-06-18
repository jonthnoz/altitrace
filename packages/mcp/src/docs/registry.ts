import { z } from 'zod/v4'
import {
  accessListInputSchema,
  blockOverridesSchema,
  bundleSchema,
  debugTransactionInputSchema,
  estimateGasInputSchema,
  simulateBundleInputSchema,
  simulateTransactionInputSchema,
  simulationStateOverrideSchema,
  stateOverrideSchema,
  traceBundleInputSchema,
  traceCallInputSchema,
  traceOutputOptionsShape,
  tracerOptionsSchema,
  transactionCallSchema,
} from '../schemas.js'

export type DocumentationKind = 'schema' | 'example' | 'guide' | 'tool'

export interface DocumentationEntry {
  id: string
  title: string
  kind: DocumentationKind
  uri: string
  mimeType: 'application/json' | 'text/markdown'
  summary: string
  content: string
}

/**
 * Tool-input schemas exposed via altitrace://schema/{name} mirror the live zod
 * source byte-for-byte. An agent that fetches one of these resources can paste
 * its content into the matching tool's input. Drift between runtime validation
 * and the documented contract is impossible by construction.
 *
 * Output-shape documentation (e.g. raw-truncation) lives alongside as a small
 * hand-authored schema clearly marked as a response shape, not a tool input.
 * Examples and narrative live in example:* and guide:*.
 */
export const toJsonSchema = (schema: z.ZodType): string =>
  JSON.stringify(z.toJSONSchema(schema, { io: 'input' }), null, 2)

const traceOutputOptionsObjectSchema = z.object(traceOutputOptionsShape)

const PRESTATE_SECTION_TRUNCATION_SCHEMA = {
  type: 'object',
  properties: {
    accountsReturned: { type: 'number' },
    accountsTruncated: { type: 'boolean' },
    storageTruncated: { type: 'boolean' },
  },
}

const RAW_TRUNCATION_SCHEMA = {
  type: 'object',
  description:
    'Per-tracer truncation metadata. Present only when raw output is included in the response. Inspect before drawing conclusions about state diffs, call depth, or struct logs — partial data without this signal would mislead analysis.',
  properties: {
    callTracer: {
      type: 'object',
      description:
        'Bounds applied to the call tracer raw payload (frames-and-logs tree).',
      properties: {
        maxDepthApplied: { type: 'number' },
        logsPerFrameLimit: { type: 'number' },
        depthTruncated: { type: 'boolean' },
        logsTruncated: { type: 'boolean' },
      },
    },
    prestateTracer: {
      type: 'object',
      description:
        'Bounds applied to the prestate tracer raw payload. In default mode only `sections.default` is set; in diff mode `sections.pre` and `sections.post` are set independently and `sections.default` is absent.',
      properties: {
        accountsLimit: { type: 'number' },
        storageSlotsPerAccountLimit: { type: 'number' },
        sections: {
          type: 'object',
          properties: {
            default: PRESTATE_SECTION_TRUNCATION_SCHEMA,
            pre: PRESTATE_SECTION_TRUNCATION_SCHEMA,
            post: PRESTATE_SECTION_TRUNCATION_SCHEMA,
          },
        },
      },
    },
    structLogger: {
      type: 'object',
      description: 'Bounds applied to the opcode struct-log raw payload.',
      properties: {
        structLogsLimit: { type: 'number' },
        structLogsReturned: { type: 'number' },
        structLogsTruncated: { type: 'boolean' },
      },
    },
  },
}

type ToolDocSpec = {
  name: string
  when: string
  notFor: string
  schemaUri?: string
  exampleUri?: string
  guideUri?: string
}

const TOOL_DOCS: ToolDocSpec[] = [
  {
    name: 'altitrace_simulate_transaction',
    when: 'Simulate one hypothetical HyperEVM transaction with optional state and block overrides.',
    notFor:
      'Does not submit to chain. For an already-executed transaction, use altitrace_debug_transaction. For multi-call sequences, use altitrace_simulate_bundle.',
    schemaUri: 'schema:simulate-transaction-request',
    exampleUri: 'example:simulate-erc20-transfer',
    guideUri: 'guide:state-overrides',
  },
  {
    name: 'altitrace_simulate_bundle',
    when: 'Simulate multiple sequential calls in one request, sharing state between calls.',
    notFor:
      'Does not provide call-tree or storage diffs. For tracing across calls, use altitrace_trace_bundle.',
    schemaUri: 'schema:simulate-bundle-request',
    guideUri: 'guide:state-overrides',
  },
  {
    name: 'altitrace_debug_transaction',
    when: 'Trace and debug an already-executed on-chain transaction by hash.',
    notFor:
      'Does not work on hypothetical calls. For a call that has not been mined, use altitrace_trace_call.',
    schemaUri: 'schema:debug-transaction-request',
    exampleUri: 'example:debug-failing-transaction',
    guideUri: 'guide:debugging',
  },
  {
    name: 'altitrace_trace_call',
    when: 'Trace a hypothetical call with call-tree, prestate diff, and optional opcode-level detail.',
    notFor:
      'Does not submit to chain. Output volume is high — start with responseMode=summary.',
    schemaUri: 'schema:trace-call-request',
    exampleUri: 'example:trace-call-with-storage-diff',
    guideUri: 'guide:response-modes',
  },
  {
    name: 'altitrace_trace_bundle',
    when: 'Trace chained bundles with cumulative state context across calls.',
    notFor:
      'Heavyweight; prefer altitrace_simulate_bundle when call-tree detail is not needed.',
    schemaUri: 'schema:trace-bundle-request',
    guideUri: 'guide:response-modes',
  },
  {
    name: 'altitrace_estimate_gas',
    when: 'Estimate gas for one call or a sequential bundle using simulation output.',
    notFor:
      'Provide exactly one of call or calls (cross-field rule). For raw access-list optimisation, see altitrace_generate_access_list.',
    schemaUri: 'schema:estimate-gas-request',
    exampleUri: 'example:estimate-bundle-gas',
    guideUri: 'guide:gas-estimation',
  },
  {
    name: 'altitrace_generate_access_list',
    when: 'Generate an EIP-2930 access list for one call.',
    notFor:
      'Does not estimate gas. For combined gas + access-list, call altitrace_estimate_gas with compareAccessList.',
    schemaUri: 'schema:access-list-request',
    exampleUri: 'example:generate-access-list',
  },
  {
    name: 'search',
    when: 'Search Altitrace documentation resources (schemas, examples, guides, tool docs).',
    notFor: 'Does not call the Altitrace API or run simulations.',
  },
  {
    name: 'fetch',
    when: 'Fetch one Altitrace documentation resource by id.',
    notFor: 'Does not call the Altitrace API or run simulations.',
  },
]

function buildToolDocContent(spec: ToolDocSpec): string {
  const lines: string[] = [
    `# ${spec.name}`,
    '',
    `**When to use:** ${spec.when}`,
    `**Not for:** ${spec.notFor}`,
  ]
  const refs: string[] = []
  if (spec.schemaUri) refs.push(`Input schema: \`${spec.schemaUri}\``)
  if (spec.exampleUri) refs.push(`Example: \`${spec.exampleUri}\``)
  if (spec.guideUri) refs.push(`Guide: \`${spec.guideUri}\``)
  if (refs.length > 0) {
    lines.push('', ...refs.map((r) => `- ${r}`))
  }
  return lines.join('\n')
}

const ERC20_HOLDER = '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c'
const USDC_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const ERC20_TRANSFER_DATA =
  '0xa9059cbb0000000000000000000000001234567890123456789012345678901234567890000000000000000000000000000000000000000000000000000000000000000a'

export const DOCUMENTATION_ENTRIES: DocumentationEntry[] = [
  {
    id: 'schema:transaction-call',
    title: 'TransactionCall Schema',
    kind: 'schema',
    uri: 'altitrace://schema/transaction-call',
    mimeType: 'application/json',
    summary:
      'Shared transaction call shape used by every simulation, trace, and access-list tool input. Derived from the live zod source.',
    content: toJsonSchema(transactionCallSchema),
  },
  {
    id: 'schema:state-override',
    title: 'State Override Schema (trace form)',
    kind: 'schema',
    uri: 'altitrace://schema/state-override',
    mimeType: 'application/json',
    summary:
      'Account state override accepted by altitrace_trace_call as a record keyed by address. Use simulation-state-override for the array-form input used by simulation tools.',
    content: toJsonSchema(stateOverrideSchema),
  },
  {
    id: 'schema:simulation-state-override',
    title: 'Simulation State Override Schema (array form)',
    kind: 'schema',
    uri: 'altitrace://schema/simulation-state-override',
    mimeType: 'application/json',
    summary:
      'Account state override accepted by altitrace_simulate_transaction, altitrace_simulate_bundle, and altitrace_estimate_gas as an array entry. Address is required.',
    content: toJsonSchema(simulationStateOverrideSchema),
  },
  {
    id: 'schema:block-overrides',
    title: 'Block Overrides Schema',
    kind: 'schema',
    uri: 'altitrace://schema/block-overrides',
    mimeType: 'application/json',
    summary:
      'Block environment override shape. Derived from the live zod source.',
    content: toJsonSchema(blockOverridesSchema),
  },
  {
    id: 'schema:tracer-options',
    title: 'Tracer Options Schema',
    kind: 'schema',
    uri: 'altitrace://schema/tracer-options',
    mimeType: 'application/json',
    summary:
      'Tracer toggles (callTracer, prestateTracer, structLogger, fourByteTracer) for altitrace_trace_call, altitrace_trace_bundle, and altitrace_debug_transaction.',
    content: toJsonSchema(tracerOptionsSchema),
  },
  {
    id: 'schema:trace-output-options',
    title: 'Trace Output Options Schema',
    kind: 'schema',
    uri: 'altitrace://schema/trace-output-options',
    mimeType: 'application/json',
    summary:
      'Bounded output knobs (responseMode, depth/log/struct/prestate caps, includeRaw) shared by all trace and debug tools. Derived from traceOutputOptionsShape.',
    content: toJsonSchema(traceOutputOptionsObjectSchema),
  },
  {
    id: 'schema:raw-truncation',
    title: 'Raw Truncation Info Schema (response shape)',
    kind: 'schema',
    uri: 'altitrace://schema/raw-truncation',
    mimeType: 'application/json',
    summary:
      'Per-tracer truncation metadata attached when raw output is included in a trace response. This is an output schema, not a tool input — agents inspect it in result.rawTruncation.',
    content: JSON.stringify(RAW_TRUNCATION_SCHEMA, null, 2),
  },
  {
    id: 'schema:bundle',
    title: 'Bundle Schema',
    kind: 'schema',
    uri: 'altitrace://schema/bundle',
    mimeType: 'application/json',
    summary:
      'Sequential transaction bundle entry used inside altitrace_trace_bundle.',
    content: toJsonSchema(bundleSchema),
  },
  {
    id: 'schema:simulate-transaction-request',
    title: 'altitrace_simulate_transaction Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/simulate-transaction-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_simulate_transaction. Mirrors the live zod input contract.',
    content: toJsonSchema(simulateTransactionInputSchema),
  },
  {
    id: 'schema:simulate-bundle-request',
    title: 'altitrace_simulate_bundle Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/simulate-bundle-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_simulate_bundle. Mirrors the live zod input contract.',
    content: toJsonSchema(simulateBundleInputSchema),
  },
  {
    id: 'schema:debug-transaction-request',
    title: 'altitrace_debug_transaction Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/debug-transaction-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_debug_transaction. Mirrors the live zod input contract.',
    content: toJsonSchema(debugTransactionInputSchema),
  },
  {
    id: 'schema:trace-call-request',
    title: 'altitrace_trace_call Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/trace-call-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_trace_call. Mirrors the live zod input contract.',
    content: toJsonSchema(traceCallInputSchema),
  },
  {
    id: 'schema:trace-bundle-request',
    title: 'altitrace_trace_bundle Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/trace-bundle-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_trace_bundle. Mirrors the live zod input contract.',
    content: toJsonSchema(traceBundleInputSchema),
  },
  {
    id: 'schema:estimate-gas-request',
    title: 'altitrace_estimate_gas Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/estimate-gas-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_estimate_gas. The "exactly one of call or calls" cross-field rule is captured in the schema description (zod superRefine — not expressible in JSON Schema alone).',
    content: toJsonSchema(estimateGasInputSchema),
  },
  {
    id: 'schema:access-list-request',
    title: 'altitrace_generate_access_list Input Schema',
    kind: 'schema',
    uri: 'altitrace://schema/access-list-request',
    mimeType: 'application/json',
    summary:
      'Exact JSON Schema for altitrace_generate_access_list (EIP-2930). block accepts a tag, 0x-prefixed hex, or a non-negative integer.',
    content: toJsonSchema(accessListInputSchema),
  },
  {
    id: 'guide:debugging',
    title: 'Debugging Failed Transactions',
    kind: 'guide',
    uri: 'altitrace://guide/debugging',
    mimeType: 'text/markdown',
    summary: 'Workflow for debugging failed or reverted transactions.',
    content: [
      '# Debugging Failed Transactions',
      '',
      'Use `altitrace_debug_transaction` for a transaction that already exists on-chain.',
      'Use `altitrace_trace_call` when the user provides transaction parameters for a hypothetical call.',
      '',
      'Prefer call tracing first. Enable opcode-level struct logs only when call frames and prestate diffs are insufficient.',
      '',
      'In final analysis, separate observed trace facts from hypotheses and recommended next checks.',
      '',
      "Start with `responseMode: 'summary'`. Escalate to `full` or `includeRaw` only when the summary is insufficient. When raw output is present, inspect `result.rawTruncation` before drawing conclusions about state diffs, call depth, or struct logs — partial data without that signal would mislead analysis.",
    ].join('\n'),
  },
  {
    id: 'guide:response-modes',
    title: 'Trace Response Modes',
    kind: 'guide',
    uri: 'altitrace://guide/response-modes',
    mimeType: 'text/markdown',
    summary:
      'How responseMode, includeRaw, and the content/structuredContent split work for trace tools.',
    content: [
      '# Trace Response Modes',
      '',
      '- `responseMode: "summary"` (default): compact, bounded summary suitable for most analysis. Cheap on tokens.',
      '- `responseMode: "full"`: full payload bounded by generous ceilings (depth 64, 1_000 logs/frame, 25_000 struct logs, 100 prestate accounts × 500 storage slots).',
      '- `includeRaw: true` (with summary mode): attaches a bounded raw payload alongside the summary. Always accompanied by `result.rawTruncation` describing what was capped.',
      '',
      'Wire shape: `content[0].text` carries a compact preview (summary, diagnostics, metadata). `structuredContent` carries the full payload. Read `structuredContent.result` for the actual data; the preview is for quick inspection only.',
      '',
      'When raw output is present, always read `rawTruncation` before reasoning about depth, logs, or prestate state — anything truncated cannot ground a definitive conclusion.',
    ].join('\n'),
  },
  {
    id: 'guide:state-overrides',
    title: 'State Override Guide',
    kind: 'guide',
    uri: 'altitrace://guide/state-overrides',
    mimeType: 'text/markdown',
    summary: 'How agents should apply Altitrace state overrides.',
    content: [
      '# State Overrides',
      '',
      'State overrides modify simulation context only. They do not submit transactions or mutate chain state.',
      '',
      'Use balance overrides for funding/impersonation scenarios, code overrides for patched contract bytecode, and storage/stateDiff overrides for targeted account storage changes.',
    ].join('\n'),
  },
  {
    id: 'guide:gas-estimation',
    title: 'Gas Estimation Guide',
    kind: 'guide',
    uri: 'altitrace://guide/gas-estimation',
    mimeType: 'text/markdown',
    summary: 'How to interpret Altitrace gas estimates.',
    content: [
      '# Gas Estimation',
      '',
      '`altitrace_estimate_gas` is simulation-backed. If a call reverts, report that the gas number is tied to failed execution.',
      '',
      'For bundles, report total gas and per-call gas. Use access lists for per-transaction optimization checks, not as a replacement for simulation.',
    ].join('\n'),
  },
  {
    id: 'example:simulate-erc20-transfer',
    title: 'Example: Simulate ERC-20 Transfer',
    kind: 'example',
    uri: 'altitrace://example/simulate-erc20-transfer',
    mimeType: 'application/json',
    summary: 'Single ERC-20 transfer simulation example.',
    content: JSON.stringify(
      {
        tool: 'altitrace_simulate_transaction',
        input: {
          call: {
            from: ERC20_HOLDER,
            to: USDC_ADDRESS,
            data: ERC20_TRANSFER_DATA,
            value: '0x0',
          },
          block: 'latest',
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'example:estimate-bundle-gas',
    title: 'Example: Estimate Bundle Gas',
    kind: 'example',
    uri: 'altitrace://example/estimate-bundle-gas',
    mimeType: 'application/json',
    summary: 'Bundle gas estimation example.',
    content: JSON.stringify(
      {
        tool: 'altitrace_estimate_gas',
        input: {
          calls: [
            {
              from: '0x742d35Cc6634C0532925a3b844Bc9e7595f06e8c',
              to: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
              data: '0x095ea7b3000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480000000000000000000000000000000000000000000000000000000000000001',
              value: '0x0',
            },
          ],
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'example:debug-failing-transaction',
    title: 'Example: Debug Failing Transaction',
    kind: 'example',
    uri: 'altitrace://example/debug-failing-transaction',
    mimeType: 'application/json',
    summary:
      'Debug a historical transaction by hash with call + prestate tracing. The hash shown is a placeholder — replace it with a real on-chain hash before running.',
    content: JSON.stringify(
      {
        tool: 'altitrace_debug_transaction',
        input: {
          transactionHash:
            '0x1111111111111111111111111111111111111111111111111111111111111111',
          tracers: { callTracer: true, prestateTracer: true },
          responseMode: 'summary',
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'example:state-override-balance',
    title: 'Example: Simulate with Balance Override',
    kind: 'example',
    uri: 'altitrace://example/state-override-balance',
    mimeType: 'application/json',
    summary:
      'Simulate an ERC-20 transfer after funding the sender via balance override.',
    content: JSON.stringify(
      {
        tool: 'altitrace_simulate_transaction',
        input: {
          call: {
            from: ERC20_HOLDER,
            to: USDC_ADDRESS,
            data: ERC20_TRANSFER_DATA,
            value: '0x0',
          },
          stateOverrides: [
            { address: ERC20_HOLDER, balance: '0x56bc75e2d63100000' },
          ],
          block: 'latest',
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'example:trace-call-with-storage-diff',
    title: 'Example: Trace Call with Storage Diff',
    kind: 'example',
    uri: 'altitrace://example/trace-call-with-storage-diff',
    mimeType: 'application/json',
    summary:
      'Trace a hypothetical call with prestate tracing to surface storage diff.',
    content: JSON.stringify(
      {
        tool: 'altitrace_trace_call',
        input: {
          call: {
            from: ERC20_HOLDER,
            to: USDC_ADDRESS,
            data: ERC20_TRANSFER_DATA,
            value: '0x0',
          },
          tracers: { callTracer: true, prestateTracer: true },
          responseMode: 'summary',
        },
      },
      null,
      2,
    ),
  },
  {
    id: 'example:generate-access-list',
    title: 'Example: Generate Access List',
    kind: 'example',
    uri: 'altitrace://example/generate-access-list',
    mimeType: 'application/json',
    summary: 'Generate an EIP-2930 access list for an ERC-20 transfer call.',
    content: JSON.stringify(
      {
        tool: 'altitrace_generate_access_list',
        input: {
          call: {
            from: ERC20_HOLDER,
            to: USDC_ADDRESS,
            data: ERC20_TRANSFER_DATA,
            value: '0x0',
          },
          block: 'latest',
        },
      },
      null,
      2,
    ),
  },
  ...TOOL_DOCS.map((spec) => ({
    id: `tool:${spec.name}`,
    title: `Tool: ${spec.name}`,
    kind: 'tool' as const,
    uri: `altitrace://tool/${spec.name}`,
    mimeType: 'text/markdown' as const,
    summary: spec.when,
    content: buildToolDocContent(spec),
  })),
]

export function findDocumentationEntry(
  idOrName: string,
): DocumentationEntry | undefined {
  const normalized = normalizeKey(idOrName)

  return DOCUMENTATION_ENTRIES.find(
    (entry) =>
      normalizeKey(entry.id) === normalized ||
      normalizeKey(entry.uri) === normalized ||
      normalizeKey(entry.id.split(':').at(-1) || '') === normalized,
  )
}

export function searchDocumentation(query: string): DocumentationEntry[] {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter(Boolean)

  if (terms.length === 0) return []

  return DOCUMENTATION_ENTRIES.map((entry) => ({
    entry,
    score: scoreEntry(entry, terms),
  }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .map((item) => item.entry)
    .slice(0, 10)
}

function scoreEntry(entry: DocumentationEntry, terms: string[]): number {
  const haystack = [
    entry.id,
    entry.title,
    entry.kind,
    entry.uri,
    entry.summary,
    entry.content,
  ]
    .join('\n')
    .toLowerCase()

  return terms.reduce((score, term) => {
    if (entry.id.toLowerCase().includes(term)) return score + 5
    if (entry.title.toLowerCase().includes(term)) return score + 4
    if (entry.summary.toLowerCase().includes(term)) return score + 3
    if (haystack.includes(term)) return score + 1
    return score
  }, 0)
}

function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/^altitrace:\/\//, '')
    .replace(/\//g, ':')
}
