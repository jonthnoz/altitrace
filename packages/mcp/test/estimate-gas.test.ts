import { describe, expect, test } from 'bun:test'
import type { SimulationRequest } from '@altitrace/sdk/types'
import { startTimer } from '../src/mcp-result.js'
import { mcpResponseOutputSchema } from '../src/schemas.js'
import {
  type EstimateGasToolContext,
  runEstimateGas,
} from '../src/tools/estimate-gas.js'
import {
  CALL,
  CONFIG,
  createSimulationResult,
  getDiagnostics,
  getStructuredContent,
  getSummary,
} from './tool-fixtures.js'

describe('altitrace_estimate_gas tool handler', () => {
  test('marks call input as a single estimate request', async () => {
    const requests: SimulationRequest[] = []
    const context = createToolContext(requests)

    const response = await runEstimateGas(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.requestKind).toBe('single')
    expect(requests[0]?.params.calls).toEqual([CALL])
  })

  test('marks calls input as a bundle estimate even with one call', async () => {
    const requests: SimulationRequest[] = []
    const context = createToolContext(requests)

    const response = await runEstimateGas(
      { calls: [CALL], responseMode: 'summary' },
      context,
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const summary = getSummary(structured)

    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(summary.requestKind).toBe('bundle')
    expect(requests[0]?.params.calls).toEqual([CALL])
  })

  test('returns the standard MCP envelope on SDK failure', async () => {
    const context: EstimateGasToolContext = {
      config: CONFIG,
      client: {
        executeSimulation: async () => {
          throw new Error('simulation unavailable')
        },
      },
    }

    const response = await runEstimateGas(
      { call: CALL, responseMode: 'summary' },
      context,
      startTimer(),
    )
    const structured = getStructuredContent(response)
    const diagnostics = getDiagnostics(structured)

    expect(response.isError).toBe(true)
    expect(mcpResponseOutputSchema.safeParse(structured).success).toBe(true)
    expect(diagnostics.errors).toEqual([
      {
        code: 'Error',
        message: 'simulation unavailable',
      },
    ])
  })
})

function createToolContext(
  requests: SimulationRequest[],
): EstimateGasToolContext {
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
