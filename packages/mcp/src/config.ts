import pkg from '../package.json' with { type: 'json' }

export type Environment = 'development' | 'production' | 'test'

export interface AltitraceMcpConfig {
  name: string
  version: string
  baseUrl: string
  timeoutMs: number
  debug: boolean
  port: number
  host: string
  maxRequestBodySize: string
  environment: Environment
  allowedOrigins: string[]
  allowedHosts: string[] | null
  rateLimitMax: number
  rateLimitWindowMs: number
  trustProxy: false | number | string
}

const DEFAULT_BASE_URL = 'https://api.altitrace.reachaltitude.xyz/v1'
const DEFAULT_TIMEOUT_MS = 60_000
const DEFAULT_PORT = 8787
const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_MAX_REQUEST_BODY_SIZE = '2mb'
const DEFAULT_RATE_LIMIT_MAX = 100
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000

function readBoolean(
  value: string | undefined,
  defaultValue: boolean,
): boolean {
  if (value === undefined) return defaultValue
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
}

function readPositiveInteger(
  name: string,
  value: string | undefined,
  defaultValue: number,
): number {
  if (value === undefined || value.trim() === '') return defaultValue

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name}=${value} is invalid; expected a positive integer`)
  }
  return parsed
}

function readEnvironment(value: string | undefined): Environment {
  if (value === undefined || value === '') return 'development'
  if (value === 'production' || value === 'prod') return 'production'
  if (value === 'development' || value === 'dev') return 'development'
  if (value === 'test') return 'test'
  throw new Error(
    `NODE_ENV=${value} is invalid; expected 'development', 'production', or 'test'`,
  )
}

function readCsv(value: string | undefined): string[] {
  if (value === undefined) return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

export function readAllowedOrigins(
  value: string | undefined,
  environment: Environment,
): string[] {
  if (value === undefined) {
    return environment === 'production' ? [] : ['*']
  }
  const list = readCsv(value)
  if (environment === 'production' && list.includes('*')) {
    throw new Error(
      'ALTITRACE_MCP_ALLOWED_ORIGINS=* is not allowed when NODE_ENV=production',
    )
  }
  return list
}

function readAllowedHosts(value: string | undefined): string[] | null {
  if (value === undefined) return null
  const list = readCsv(value)
  return list.length > 0 ? list : null
}

export function readTrustProxy(
  value: string | undefined,
  environment: Environment,
): false | number | string {
  if (value === undefined) {
    return environment === 'production' ? 1 : false
  }

  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()

  if (lower === 'true') {
    throw new Error(
      'ALTITRACE_MCP_TRUST_PROXY=true is rejected (trusts all upstreams, allows X-Forwarded-For spoofing). Use a hop count (e.g. 1) or a CIDR/named range.',
    )
  }

  if (lower === 'false' || trimmed === '0' || trimmed === '') return false

  const asInt = Number(trimmed)
  if (Number.isInteger(asInt) && asInt >= 1) return asInt

  // Pass through other strings (CIDR, 'loopback', 'linklocal', etc.)
  return trimmed
}

export function readConfig(
  env: NodeJS.ProcessEnv = process.env,
): AltitraceMcpConfig {
  const environment = readEnvironment(env.NODE_ENV)

  return {
    name: 'altitrace',
    version: pkg.version,
    baseUrl: env.ALTITRACE_BASE_URL || DEFAULT_BASE_URL,
    timeoutMs: readPositiveInteger(
      'ALTITRACE_TIMEOUT_MS',
      env.ALTITRACE_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
    ),
    debug: readBoolean(env.ALTITRACE_DEBUG, false),
    port: readPositiveInteger(
      'ALTITRACE_MCP_PORT',
      env.ALTITRACE_MCP_PORT,
      DEFAULT_PORT,
    ),
    host: env.ALTITRACE_MCP_HOST || DEFAULT_HOST,
    maxRequestBodySize:
      env.ALTITRACE_MCP_MAX_BODY || DEFAULT_MAX_REQUEST_BODY_SIZE,
    environment,
    allowedOrigins: readAllowedOrigins(
      env.ALTITRACE_MCP_ALLOWED_ORIGINS,
      environment,
    ),
    allowedHosts: readAllowedHosts(env.ALTITRACE_MCP_ALLOWED_HOSTS),
    rateLimitMax: readPositiveInteger(
      'ALTITRACE_MCP_RATE_LIMIT_MAX',
      env.ALTITRACE_MCP_RATE_LIMIT_MAX,
      DEFAULT_RATE_LIMIT_MAX,
    ),
    rateLimitWindowMs: readPositiveInteger(
      'ALTITRACE_MCP_RATE_LIMIT_WINDOW_MS',
      env.ALTITRACE_MCP_RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS,
    ),
    trustProxy: readTrustProxy(env.ALTITRACE_MCP_TRUST_PROXY, environment),
  }
}
