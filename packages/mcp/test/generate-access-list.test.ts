import { describe, expect, test } from 'bun:test'
import type { TransactionCall } from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  type GenerateAccessListToolContext,
  runGenerateAccessList,
} from '../src/tools/generate-access-list.js'
import {
  CALL,
  CONFIG,
  createAccessListResult,
  getDiagnostics,
  getResult,
  getStructuredContent,
  getSummary,
  OTHER_ADDRESS,
  SLOT,
  VALUE,
} from './tool-fixtures.js'

describe('altitrace_generate_access_list tool handler', () => {
  test('returns account and storage slot counts in summary mode', async () => {
    const calls: TransactionCall[] = []

    const response = await runGenerateAccessList(
      { call: CALL, responseMode: 'summary' },
      createToolContext(calls),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.accountCount).toBe(1)
    expect(summary.storageSlotCount).toBe(2)
    expect(calls).toEqual([CALL])
  })

  test('exposes raw EIP-2930 accessList alongside accessListSummary', async () => {
    const response = await runGenerateAccessList(
      { call: CALL, responseMode: 'summary' },
      createToolContext([]),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.accessList).toEqual([
      { address: OTHER_ADDRESS, storageKeys: [SLOT, VALUE] },
    ])
    expect(result.accessListSummary).toEqual([
      {
        address: OTHER_ADDRESS,
        storageSlotCount: 2,
        storageSlots: [SLOT, VALUE],
      },
    ])
  })

  test('returns raw access list payload in full mode', async () => {
    const response = await runGenerateAccessList(
      { call: CALL, responseMode: 'full' },
      createToolContext([]),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeDefined()
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: GenerateAccessListToolContext = {
      config: CONFIG,
      client: {
        generateAccessList: async () => {
          throw new Error('access list unavailable')
        },
      },
    }

    const response = await runGenerateAccessList(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'access list unavailable' },
    ])
  })
})

function createToolContext(
  calls: TransactionCall[],
): GenerateAccessListToolContext {
  return {
    config: CONFIG,
    client: {
      generateAccessList: async (call: TransactionCall) => {
        calls.push(call)
        return createAccessListResult()
      },
    },
  }
}
