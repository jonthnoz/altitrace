export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[]
export type JsonObject = { [key: string]: JsonValue }

export function toJsonValue(value: unknown): JsonValue {
  if (value === null) return null

  const valueType = typeof value

  if (valueType === 'string') return value as string
  if (valueType === 'number') {
    const numberValue = value as number
    // Non-finite numbers (NaN, ±Infinity) cannot be expressed in JSON; emit null
    // rather than a misleading string. No upstream produces non-finite values
    // today — this is a defensive backstop.
    return Number.isFinite(numberValue) ? numberValue : null
  }
  if (valueType === 'boolean') return value as boolean
  if (valueType === 'bigint') return (value as bigint).toString()
  if (valueType === 'undefined') return null
  if (valueType === 'function' || valueType === 'symbol') return null

  if (Array.isArray(value)) {
    return value.map((item) => toJsonValue(item))
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    }
  }

  const record = value as Record<string, unknown>
  const output: JsonObject = {}

  // SDK extended responses (e.g. extendTracerResponse, extendSimulationResult)
  // attach helper methods (`isSuccess`, `getTotalGasUsed`, …) as own enumerable
  // function-valued properties via direct assignment, so `typeof === 'function'`
  // is the correct filter — prototype iteration would miss them.
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === 'undefined' || typeof item === 'function') continue
    output[key] = toJsonValue(item)
  }

  return output
}

export function stringifyJson(value: unknown): string {
  return JSON.stringify(toJsonValue(value))
}

export function assignDefined<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined,
): void {
  if (value !== undefined) {
    target[key] = value
  }
}
