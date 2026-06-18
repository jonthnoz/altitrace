import { describe, expect, test } from 'bun:test'
import type { SimulationRequest } from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  runSimulateTransaction,
  type SimulateTransactionToolContext,
} from '../src/tools/simulate-transaction.js'
import {
  CALL,
  CONFIG,
  createSimulationResult,
  getDiagnostics,
  getResult,
  getStructuredContent,
  getSummary,
} from './tool-fixtures.js'

describe('altitrace_simulate_transaction tool handler', () => {
  test('returns a valid summary response and forwards one call', async () => {
    const requests: SimulationRequest[] = []
    const context = createToolContext(requests)

    const response = await runSimulateTransaction(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.status).toBe('success')
    expect(summary.callCount).toBe(1)
    expect(requests[0]?.params.calls).toEqual([CALL])
  })

  test('returns raw simulation payload in full mode', async () => {
    const response = await runSimulateTransaction(
      { call: CALL, responseMode: 'full' },
      createToolContext([]),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeDefined()
    expect(result.request).toBeDefined()
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: SimulateTransactionToolContext = {
      config: CONFIG,
      client: {
        executeSimulation: async () => {
          throw new Error('simulation unavailable')
        },
      },
    }

    const response = await runSimulateTransaction(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'simulation unavailable' },
    ])
  })
})

function createToolContext(
  requests: SimulationRequest[],
): SimulateTransactionToolContext {
  return {
    config: CONFIG,
    client: {
      executeSimulation: async (request: SimulationRequest) => {
        requests.push(request)
        return createSimulationResult(request.params.calls.length)
      },
    },
  }
}
