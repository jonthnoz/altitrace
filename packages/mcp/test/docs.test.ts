import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js'
import { describe, expect, test } from 'bun:test'
import { z } from 'zod/v4'
import {
  DOCUMENTATION_ENTRIES,
  findDocumentationEntry,
  searchDocumentation,
} from '../src/docs/registry.js'
import {
  buildResourceList,
  completeResourceName,
  readDocumentationTemplate,
} from '../src/resources.js'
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
} from '../src/schemas.js'

const EXAMPLE_INPUT_VALIDATORS = {
  altitrace_simulate_transaction: simulateTransactionInputSchema,
  altitrace_estimate_gas: estimateGasInputSchema,
  altitrace_debug_transaction: debugTransactionInputSchema,
  altitrace_trace_call: traceCallInputSchema,
  altitrace_generate_access_list: accessListInputSchema,
} as const

const ZOD_BACKED_SCHEMAS: Record<string, z.ZodType> = {
  'schema:transaction-call': transactionCallSchema,
  'schema:state-override': stateOverrideSchema,
  'schema:simulation-state-override': simulationStateOverrideSchema,
  'schema:block-overrides': blockOverridesSchema,
  'schema:tracer-options': tracerOptionsSchema,
  'schema:trace-output-options': z.object(traceOutputOptionsShape),
  'schema:bundle': bundleSchema,
  'schema:simulate-transaction-request': simulateTransactionInputSchema,
  'schema:simulate-bundle-request': simulateBundleInputSchema,
  'schema:debug-transaction-request': debugTransactionInputSchema,
  'schema:trace-call-request': traceCallInputSchema,
  'schema:trace-bundle-request': traceBundleInputSchema,
  'schema:estimate-gas-request': estimateGasInputSchema,
  'schema:access-list-request': accessListInputSchema,
}

const TOOL_TO_SCHEMA = {
  altitrace_simulate_transaction: 'schema:simulate-transaction-request',
  altitrace_simulate_bundle: 'schema:simulate-bundle-request',
  altitrace_debug_transaction: 'schema:debug-transaction-request',
  altitrace_trace_call: 'schema:trace-call-request',
  altitrace_trace_bundle: 'schema:trace-bundle-request',
  altitrace_estimate_gas: 'schema:estimate-gas-request',
  altitrace_generate_access_list: 'schema:access-list-request',
} as const

type JsonSchemaNode = {
  type?: string | string[]
  minimum?: number
  anyOf?: JsonSchemaNode[]
  oneOf?: JsonSchemaNode[]
  allOf?: JsonSchemaNode[]
}

function findIntegerWithMinZero(node: JsonSchemaNode | undefined): boolean {
  if (!node) return false
  const types = Array.isArray(node.type)
    ? node.type
    : node.type
      ? [node.type]
      : []
  if (
    (types.includes('integer') || types.includes('number')) &&
    node.minimum === 0
  ) {
    return true
  }
  for (const variants of [node.anyOf, node.oneOf, node.allOf]) {
    if (variants?.some(findIntegerWithMinZero)) return true
  }
  return false
}

describe('documentation registry', () => {
  test('contains schemas, examples, guides, and tool docs', () => {
    expect(DOCUMENTATION_ENTRIES.some((entry) => entry.kind === 'schema')).toBe(
      true,
    )
    expect(
      DOCUMENTATION_ENTRIES.some((entry) => entry.kind === 'example'),
    ).toBe(true)
    expect(DOCUMENTATION_ENTRIES.some((entry) => entry.kind === 'guide')).toBe(
      true,
    )
    expect(
      DOCUMENTATION_ENTRIES.some(
        (entry) => entry.id === 'tool:altitrace_trace_call',
      ),
    ).toBe(true)
  })

  test('finds entries by id, uri, and short name', () => {
    const byId = findDocumentationEntry('schema:transaction-call')
    const byUri = findDocumentationEntry('altitrace://schema/transaction-call')
    const byShortName = findDocumentationEntry('transaction-call')

    expect(byId?.id).toBe('schema:transaction-call')
    expect(byUri?.id).toBe('schema:transaction-call')
    expect(byShortName?.id).toBe('schema:transaction-call')
  })

  test('searches documentation by relevant terms', () => {
    const ids = searchDocumentation('bundle gas').map((entry) => entry.id)

    expect(ids).toContain('example:estimate-bundle-gas')
    expect(ids).toContain('guide:gas-estimation')
  })

  test('exposes trace output and raw truncation contracts as registry entries', () => {
    const ids = DOCUMENTATION_ENTRIES.map((entry) => entry.id)

    expect(ids).toContain('schema:trace-output-options')
    expect(ids).toContain('schema:raw-truncation')
    expect(ids).toContain('guide:response-modes')
  })

  test('debugging guide references rawTruncation and responseMode', () => {
    const guide = DOCUMENTATION_ENTRIES.find(
      (entry) => entry.id === 'guide:debugging',
    )

    expect(guide).toBeDefined()
    expect(guide?.content).toContain('rawTruncation')
    expect(guide?.content).toContain('responseMode')
  })
})

describe('documentation registry contract', () => {
  test('IDs and URIs are unique across the registry', () => {
    const ids = DOCUMENTATION_ENTRIES.map((entry) => entry.id)
    const uris = DOCUMENTATION_ENTRIES.map((entry) => entry.uri)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(uris).size).toBe(uris.length)
  })

  test('every JSON entry has parseable JSON content', () => {
    for (const entry of DOCUMENTATION_ENTRIES) {
      if (entry.mimeType !== 'application/json') continue
      expect(() => JSON.parse(entry.content)).not.toThrow()
    }
  })

  test('schema:access-list-request requires call and supports non-negative integer block', () => {
    const entry = findDocumentationEntry('schema:access-list-request')
    expect(entry).toBeDefined()
    const schema = JSON.parse(entry?.content ?? 'null') as {
      required?: string[]
      properties?: { block?: JsonSchemaNode }
    }
    expect(schema.required).toContain('call')
    expect(findIntegerWithMinZero(schema.properties?.block)).toBe(true)
  })

  test('every example input round-trips through its live zod schema', () => {
    for (const entry of DOCUMENTATION_ENTRIES) {
      if (entry.kind !== 'example') continue
      const payload = JSON.parse(entry.content) as {
        tool: keyof typeof EXAMPLE_INPUT_VALIDATORS
        input: unknown
      }
      const validator = EXAMPLE_INPUT_VALIDATORS[payload.tool]
      expect(validator).toBeDefined()
      const result = validator.safeParse(payload.input)
      if (!result.success) {
        throw new Error(
          `${entry.id} failed: ${JSON.stringify(result.error.issues)}`,
        )
      }
    }
  })

  test('exposes every canonical schema and example', () => {
    const ids = new Set(DOCUMENTATION_ENTRIES.map((entry) => entry.id))
    for (const id of [
      'schema:transaction-call',
      'schema:state-override',
      'schema:simulation-state-override',
      'schema:block-overrides',
      'schema:tracer-options',
      'schema:trace-output-options',
      'schema:raw-truncation',
      'schema:bundle',
      'schema:simulate-transaction-request',
      'schema:simulate-bundle-request',
      'schema:debug-transaction-request',
      'schema:trace-call-request',
      'schema:trace-bundle-request',
      'schema:estimate-gas-request',
      'schema:access-list-request',
      'example:simulate-erc20-transfer',
      'example:debug-failing-transaction',
      'example:state-override-balance',
      'example:trace-call-with-storage-diff',
      'example:estimate-bundle-gas',
      'example:generate-access-list',
    ]) {
      expect(ids.has(id)).toBe(true)
    }
  })

  for (const [id, schema] of Object.entries(ZOD_BACKED_SCHEMAS)) {
    test(`${id} matches the live zod derivation byte-for-byte`, () => {
      const entry = findDocumentationEntry(id)
      expect(entry).toBeDefined()
      const expected = JSON.stringify(
        z.toJSONSchema(schema, { io: 'input' }),
        null,
        2,
      )
      expect(entry?.content).toBe(expected)
    })
  }

  test('every Altitrace tool has a registry input-schema resource', () => {
    for (const id of Object.values(TOOL_TO_SCHEMA)) {
      expect(findDocumentationEntry(id)).toBeDefined()
    }
  })

  test('removed legacy schema names do not resolve', () => {
    expect(findDocumentationEntry('schema:simulation-request')).toBeUndefined()
    expect(findDocumentationEntry('simulation-request')).toBeUndefined()
    expect(findDocumentationEntry('schema:trace-config')).toBeUndefined()
    expect(findDocumentationEntry('trace-config')).toBeUndefined()
  })

  test('cross-field constraints surface in derived schema descriptions', () => {
    const overrideSchema = JSON.parse(
      findDocumentationEntry('schema:state-override')?.content ?? 'null',
    ) as { description?: string }
    expect(overrideSchema.description).toMatch(/exactly one storage mode/i)

    const simOverrideSchema = JSON.parse(
      findDocumentationEntry('schema:simulation-state-override')?.content ??
        'null',
    ) as { description?: string }
    expect(simOverrideSchema.description).toMatch(/address is required/i)

    const estimateSchema = JSON.parse(
      findDocumentationEntry('schema:estimate-gas-request')?.content ?? 'null',
    ) as { description?: string }
    expect(estimateSchema.description).toMatch(
      /exactly one of call .*or.* calls/i,
    )
  })

  test('schema:raw-truncation remains the documented response shape', () => {
    const entry = findDocumentationEntry('schema:raw-truncation')
    expect(entry?.summary).toMatch(/output schema/i)
    expect(() => JSON.parse(entry?.content ?? 'null')).not.toThrow()
  })

  test('readDocumentationTemplate rejects unknown slug with InvalidParams', () => {
    const uri = new URL('altitrace://schema/does-not-exist')
    let caught: unknown
    try {
      readDocumentationTemplate(uri, 'does-not-exist', 'schema')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(McpError)
    expect((caught as McpError).code).toBe(ErrorCode.InvalidParams)
  })

  test('readDocumentationTemplate rejects cross-kind hits (closes trailing-slug leak)', () => {
    const uri = new URL('altitrace://schema/simulate-erc20-transfer')
    let caught: unknown
    try {
      readDocumentationTemplate(uri, 'simulate-erc20-transfer', 'schema')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(McpError)
    expect((caught as McpError).code).toBe(ErrorCode.InvalidParams)
  })

  test('completeResourceName is slug-anchored and kind-isolated', () => {
    const tra = completeResourceName('schema', 'tra')
    expect(tra).toContain('transaction-call')
    expect(tra).toContain('trace-call-request')
    expect(tra.every((slug) => !slug.includes(':'))).toBe(true)

    expect(completeResourceName('schema', 'schema:tra')).toEqual([])

    const examples = completeResourceName('example', '')
    expect(examples).toContain('simulate-erc20-transfer')
    expect(examples).not.toContain('transaction-call')
  })

  test('every guide entry uses singular altitrace://guide/ and resolves via URI', () => {
    for (const entry of DOCUMENTATION_ENTRIES.filter(
      (e) => e.kind === 'guide',
    )) {
      expect(entry.uri.startsWith('altitrace://guide/')).toBe(true)
      expect(findDocumentationEntry(entry.uri)?.id).toBe(entry.id)
    }
  })

  test('every Altitrace tool doc references its canonical schema', () => {
    for (const [tool, schemaId] of Object.entries(TOOL_TO_SCHEMA)) {
      const doc = findDocumentationEntry(`tool:${tool}`)
      expect(doc?.content).toContain(`\`${schemaId}\``)
    }
  })

  test('buildResourceList returns spec-shaped Resource[] per kind', () => {
    for (const kind of ['schema', 'example', 'tool', 'guide'] as const) {
      const resources = buildResourceList(kind)
      const registryUris = DOCUMENTATION_ENTRIES.filter(
        (e) => e.kind === kind,
      ).map((e) => e.uri)
      expect(resources.map((r) => r.uri).sort()).toEqual(registryUris.sort())
      for (const r of resources) {
        expect(r.name).not.toContain(':')
        expect(typeof r.title).toBe('string')
        expect(typeof r.description).toBe('string')
        expect(typeof r.mimeType).toBe('string')
      }
    }
  })

  test('tool-doc cross-references all resolve to the right kind', () => {
    const refRe = /`((?:schema|example|guide):[a-z0-9-]+)`/g
    for (const entry of DOCUMENTATION_ENTRIES.filter((e) =>
      e.id.startsWith('tool:altitrace_'),
    )) {
      for (const match of entry.content.matchAll(refRe)) {
        const ref = match[1]
        if (!ref) continue
        const target = findDocumentationEntry(ref)
        expect(target?.id).toBe(ref)
      }
    }
  })
})
