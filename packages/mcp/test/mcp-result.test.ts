import { describe, expect, test } from 'bun:test'
import {
  createFailureResult,
  createSuccessResult,
  startTimer,
} from '../src/mcp-result.js'
import { CONFIG, getStructuredContent } from './tool-fixtures.js'

describe('createSuccessResult metadata.executionTimeMs', () => {
  test('emits a non-negative integer duration via startTimer()', () => {
    const startedAt = startTimer()
    const response = createSuccessResult({
      operation: 'altitrace_test_success',
      summary: { status: 'success' },
      result: { ok: true },
      config: CONFIG,
      responseMode: 'summary',
      startedAt,
    })

    const structured = getStructuredContent(response)
    const metadata = getMetadata(structured)
    const executionTimeMs = metadata.executionTimeMs

    expect(typeof executionTimeMs).toBe('number')
    expect(Number.isInteger(executionTimeMs)).toBe(true)
    expect(executionTimeMs as number).toBeGreaterThanOrEqual(0)
  })
})

describe('createFailureResult metadata.executionTimeMs', () => {
  test('emits a non-negative integer duration via startTimer()', () => {
    const startedAt = startTimer()
    const response = createFailureResult({
      operation: 'altitrace_test_failure',
      error: new Error('boom'),
      config: CONFIG,
      responseMode: 'summary',
      startedAt,
    })

    const structured = getStructuredContent(response)
    const metadata = getMetadata(structured)
    const executionTimeMs = metadata.executionTimeMs

    expect(response.isError).toBe(true)
    expect(typeof executionTimeMs).toBe('number')
    expect(Number.isInteger(executionTimeMs)).toBe(true)
    expect(executionTimeMs as number).toBeGreaterThanOrEqual(0)
  })
})

describe('preview envelope in content[0].text', () => {
  test('success: omits result, includes resultOmitted/resultLocation markers', () => {
    const response = createSuccessResult({
      operation: 'altitrace_test_success',
      summary: { status: 'success' },
      result: { large: 'payload' },
      config: CONFIG,
      responseMode: 'summary',
      startedAt: startTimer(),
    })

    const text = (response.content[0] as { type: 'text'; text: string }).text
    const preview = JSON.parse(text) as Record<string, unknown>

    expect(preview.result).toBeUndefined()
    expect(preview.resultOmitted).toBe(true)
    expect(preview.resultLocation).toBe('structuredContent.result')
    expect(preview.summary).toEqual({ status: 'success' })

    const structured = getStructuredContent(response)
    expect(structured.result).toEqual({ large: 'payload' })
  })

  test('failure: omits result and the resultOmitted/resultLocation markers', () => {
    const response = createFailureResult({
      operation: 'altitrace_test_failure',
      error: new Error('boom'),
      config: CONFIG,
      responseMode: 'summary',
      startedAt: startTimer(),
    })

    const text = (response.content[0] as { type: 'text'; text: string }).text
    const preview = JSON.parse(text) as Record<string, unknown>

    expect(preview.result).toBeUndefined()
    expect(preview.resultOmitted).toBeUndefined()
    expect(preview.resultLocation).toBeUndefined()

    const structured = getStructuredContent(response)
    expect(structured.result).toBe(null)
  })
})

function getMetadata(
  structured: Record<string, unknown>,
): Record<string, unknown> {
  const value = structured.metadata
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Missing metadata')
  }
  return value as Record<string, unknown>
}
