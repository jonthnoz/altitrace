import { describe, expect, test } from 'bun:test'
import {
  readAllowedOrigins,
  readConfig,
  readTrustProxy,
} from '../src/config.js'

describe('MCP config', () => {
  test('uses defaults for empty environment (development)', () => {
    expect(readConfig({})).toEqual({
      name: 'altitrace',
      version: '0.1.0',
      baseUrl: 'https://api.altitrace.reachaltitude.xyz/v1',
      timeoutMs: 60_000,
      debug: false,
      port: 8787,
      host: '127.0.0.1',
      maxRequestBodySize: '2mb',
      environment: 'development',
      allowedOrigins: ['*'],
      allowedHosts: null,
      rateLimitMax: 100,
      rateLimitWindowMs: 60_000,
      trustProxy: false,
    })
  })

  test('throws on malformed integer env var', () => {
    expect(() => readConfig({ ALTITRACE_MCP_PORT: 'abc' })).toThrow(
      /ALTITRACE_MCP_PORT=abc is invalid; expected a positive integer/,
    )
    expect(() => readConfig({ ALTITRACE_MCP_RATE_LIMIT_MAX: '-5' })).toThrow(
      /ALTITRACE_MCP_RATE_LIMIT_MAX=-5 is invalid/,
    )
  })

  test('throws on unknown NODE_ENV', () => {
    expect(() => readConfig({ NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV=staging is invalid/,
    )
  })

  test('empty NODE_ENV resolves to development', () => {
    expect(readConfig({ NODE_ENV: '' })).toMatchObject({
      environment: 'development',
      allowedOrigins: ['*'],
    })
  })

  test('production defaults are fail-closed', () => {
    expect(readConfig({ NODE_ENV: 'production' })).toMatchObject({
      environment: 'production',
      allowedOrigins: [],
      allowedHosts: null,
      trustProxy: 1,
    })
  })

  test('parses supported environment overrides', () => {
    expect(
      readConfig({
        ALTITRACE_BASE_URL: 'http://127.0.0.1:3000/v1',
        ALTITRACE_TIMEOUT_MS: '15000',
        ALTITRACE_DEBUG: 'true',
        ALTITRACE_MCP_PORT: '9999',
        ALTITRACE_MCP_HOST: '0.0.0.0',
        ALTITRACE_MCP_MAX_BODY: '5mb',
        ALTITRACE_MCP_ALLOWED_ORIGINS: 'https://claude.ai, https://chatgpt.com',
        ALTITRACE_MCP_ALLOWED_HOSTS: 'mcp.altitrace.reachaltitude.xyz',
        ALTITRACE_MCP_RATE_LIMIT_MAX: '30',
        ALTITRACE_MCP_RATE_LIMIT_WINDOW_MS: '10000',
        ALTITRACE_MCP_TRUST_PROXY: '2',
      }),
    ).toMatchObject({
      baseUrl: 'http://127.0.0.1:3000/v1',
      timeoutMs: 15_000,
      debug: true,
      port: 9999,
      host: '0.0.0.0',
      maxRequestBodySize: '5mb',
      allowedOrigins: ['https://claude.ai', 'https://chatgpt.com'],
      allowedHosts: ['mcp.altitrace.reachaltitude.xyz'],
      rateLimitMax: 30,
      rateLimitWindowMs: 10_000,
      trustProxy: 2,
    })
  })
})

describe('readAllowedOrigins', () => {
  test('dev default is wildcard', () => {
    expect(readAllowedOrigins(undefined, 'development')).toEqual(['*'])
  })

  test('prod default is empty (block all browser-origin)', () => {
    expect(readAllowedOrigins(undefined, 'production')).toEqual([])
  })

  test('rejects wildcard in production', () => {
    expect(() => readAllowedOrigins('*', 'production')).toThrow(
      /not allowed when NODE_ENV=production/,
    )
    expect(() =>
      readAllowedOrigins('https://claude.ai,*', 'production'),
    ).toThrow(/not allowed when NODE_ENV=production/)
  })

  test('parses CSV with whitespace', () => {
    expect(
      readAllowedOrigins(
        'https://claude.ai, https://chatgpt.com',
        'production',
      ),
    ).toEqual(['https://claude.ai', 'https://chatgpt.com'])
  })
})

describe('readTrustProxy', () => {
  test('unset defaults to false in dev/test, 1 in prod', () => {
    expect(readTrustProxy(undefined, 'development')).toBe(false)
    expect(readTrustProxy(undefined, 'test')).toBe(false)
    expect(readTrustProxy(undefined, 'production')).toBe(1)
  })

  test('false / 0 / empty → false', () => {
    expect(readTrustProxy('false', 'production')).toBe(false)
    expect(readTrustProxy('0', 'production')).toBe(false)
    expect(readTrustProxy('', 'production')).toBe(false)
  })

  test('rejects literal "true" in all environments', () => {
    for (const env of ['development', 'production', 'test'] as const) {
      expect(() => readTrustProxy('true', env)).toThrow(/rejected/)
      expect(() => readTrustProxy('TRUE', env)).toThrow(/rejected/)
    }
  })

  test('positive integers parse to number (hop count)', () => {
    expect(readTrustProxy('1', 'production')).toBe(1)
    expect(readTrustProxy('5', 'production')).toBe(5)
  })

  test('passes CIDR/named ranges through', () => {
    expect(readTrustProxy('loopback', 'production')).toBe('loopback')
    expect(readTrustProxy('192.168.0.0/16', 'production')).toBe(
      '192.168.0.0/16',
    )
  })
})
