import { describe, expect, test } from 'bun:test'
import type { SimulationRequest } from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  runSimulateBundle,
  type SimulateBundleToolContext,
} from '../src/tools/simulate-bundle.js'
import {
  CALL,
  CONFIG,
  createSimulationResult,
  getDiagnostics,
  getResult,
  getStructuredContent,
  getSummary,
  OTHER_ADDRESS,
} from './tool-fixtures.js'

describe('altitrace_simulate_bundle tool handler', () => {
  test('returns a valid summary response and forwards every call', async () => {
    const requests: SimulationRequest[] = []
    const calls = [CALL, { ...CALL, to: OTHER_ADDRESS, value: '0x1' }]

    const response = await runSimulateBundle(
      { calls, responseMode: 'summary' },
      createToolContext(requests),
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.callCount).toBe(2)
    expect(requests[0]?.params.calls).toEqual(calls)
  })

  test('returns raw simulation payload in full mode', async () => {
    const response = await runSimulateBundle(
      { calls: [CALL], responseMode: 'full' },
      createToolContext([]),
      startTimer(),
    )
    const result = getResult(getStructuredContent(response))

    expect(result.raw).toBeDefined()
    expect(result.request).toBeDefined()
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: SimulateBundleToolContext = {
      config: CONFIG,
      client: {
        executeSimulation: async () => {
          throw new Error('bundle simulation unavailable')
        },
      },
    }

    const response = await runSimulateBundle(
      { calls: [CALL], responseMode: 'summary' },
      context,
      startTimer(),
    )
    const diagnostics = getDiagnostics(getStructuredContent(response))

    expect(response.isError).toBe(true)
    expect(diagnostics.errors).toEqual([
      { code: 'Error', message: 'bundle simulation unavailable' },
    ])
  })
})

function createToolContext(
  requests: SimulationRequest[],
): SimulateBundleToolContext {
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
