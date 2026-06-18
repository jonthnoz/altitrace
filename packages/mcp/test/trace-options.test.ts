import { describe, expect, test } from 'bun:test'
import { toDirectTracerOptions } from '../src/tools/trace-options.js'

describe('toDirectTracerOptions', () => {
  test('applies plan defaults when tracers is undefined', () => {
    expect(toDirectTracerOptions(undefined)).toEqual({
      callTracer: true,
      prestateTracer: true,
      structLogger: false,
      fourByteTracer: false,
    })
  })

  test('preserves explicit `false` opt-outs', () => {
    expect(toDirectTracerOptions({ prestateTracer: false })).toEqual({
      callTracer: true,
      prestateTracer: false,
      structLogger: false,
      fourByteTracer: false,
    })
  })

  test('preserves explicit `true` opt-ins for normally-off tracers', () => {
    expect(toDirectTracerOptions({ structLogger: true })).toEqual({
      callTracer: true,
      prestateTracer: true,
      structLogger: true,
      fourByteTracer: false,
    })
  })
})
