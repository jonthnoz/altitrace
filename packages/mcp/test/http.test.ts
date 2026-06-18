import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { buildApp } from '../src/app.js'
import type { AltitraceMcpConfig } from '../src/config.js'

const BASE_CONFIG: AltitraceMcpConfig = {
  name: 'altitrace',
  version: '0.1.0',
  baseUrl: 'http://127.0.0.1:65535/v1',
  timeoutMs: 60_000,
  debug: false,
  port: 0,
  host: '127.0.0.1',
  maxRequestBodySize: '2mb',
  environment: 'test',
  allowedOrigins: ['*'],
  allowedHosts: null,
  rateLimitMax: 100,
  rateLimitWindowMs: 60_000,
  trustProxy: false,
}

interface Harness {
  url: string
  close: () => Promise<void>
}

async function start(overrides: Partial<AltitraceMcpConfig>): Promise<Harness> {
  const config: AltitraceMcpConfig = { ...BASE_CONFIG, ...overrides }
  const app = buildApp(config)
  const server: Server = createServer(app)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      }),
  }
}

const INIT_BODY = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  },
})

const ACCEPT_BOTH = 'application/json, text/event-stream'

describe('buildApp boot-time guards', () => {
  test('production without ALTITRACE_MCP_ALLOWED_HOSTS throws', () => {
    expect(() =>
      buildApp({ ...BASE_CONFIG, environment: 'production' }),
    ).toThrow(
      /ALTITRACE_MCP_ALLOWED_HOSTS is required when NODE_ENV=production/,
    )
  })

  test('non-loopback bind without allowedHosts throws', () => {
    expect(() => buildApp({ ...BASE_CONFIG, host: '0.0.0.0' })).toThrow(
      /must be set when binding to a non-loopback interface/,
    )
  })

  test('loopback bind in dev/test without allowedHosts succeeds', () => {
    expect(() => buildApp({ ...BASE_CONFIG, host: '127.0.0.1' })).not.toThrow()
  })

  test('production with explicit allowedHosts succeeds', () => {
    expect(() =>
      buildApp({
        ...BASE_CONFIG,
        environment: 'production',
        allowedHosts: ['mcp.example.com'],
        allowedOrigins: [],
      }),
    ).not.toThrow()
  })
})

describe('Host gate', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = await start({})
  })

  afterEach(async () => {
    await harness.close()
  })

  test('rejects unrecognized Host header on loopback bind', async () => {
    const res = await fetch(`${harness.url}/health`, {
      headers: { host: 'evil.example.com' },
    })
    expect(res.status).toBe(403)
  })

  test('accepts loopback Host', async () => {
    const res = await fetch(`${harness.url}/health`)
    expect(res.status).toBe(200)
  })
})

describe('Origin gate (production allowlist)', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = await start({
      environment: 'production',
      allowedHosts: ['127.0.0.1'],
      allowedOrigins: ['https://claude.ai'],
    })
  })

  afterEach(async () => {
    await harness.close()
  })

  test('blocks POST with disallowed Origin (403 JSON-RPC)', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: ACCEPT_BOTH,
        origin: 'https://evil.com',
      },
      body: INIT_BODY,
    })
    expect(res.status).toBe(403)
    const json = (await res.json()) as {
      jsonrpc: string
      error: { code: number; message: string }
    }
    expect(json.jsonrpc).toBe('2.0')
    expect(json.error.code).toBe(-32000)
    expect(json.error.message).toMatch(/Origin not allowed/)
  })

  test('blocks OPTIONS preflight with disallowed Origin (403, no CORS headers)', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://evil.com',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    })
    expect(res.status).toBe(403)
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  test('allows OPTIONS preflight with allowed Origin', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://claude.ai',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://claude.ai',
    )
  })

  test('allows POST with no Origin header (server-to-server)', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
      body: INIT_BODY,
    })
    expect(res.status).toBe(200)
  })
})

describe('Origin gate (production empty allowlist)', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = await start({
      environment: 'production',
      allowedHosts: ['127.0.0.1'],
      allowedOrigins: [],
    })
  })

  afterEach(async () => {
    await harness.close()
  })

  test('blocks any browser-origin request', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: ACCEPT_BOTH,
        origin: 'https://anything.com',
      },
      body: INIT_BODY,
    })
    expect(res.status).toBe(403)
  })

  test('allows server-to-server (no Origin)', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
      body: INIT_BODY,
    })
    expect(res.status).toBe(200)
  })
})

describe('/mcp transport behavior', () => {
  let harness: Harness

  beforeEach(async () => {
    harness = await start({})
  })

  afterEach(async () => {
    await harness.close()
  })

  test('initialize returns no mcp-session-id (stateless)', async () => {
    const res = await fetch(`${harness.url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
      body: INIT_BODY,
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('mcp-session-id')).toBeNull()
  })

  test('GET /mcp returns 405 with Allow header', async () => {
    const res = await fetch(`${harness.url}/mcp`)
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST, OPTIONS')
  })

  test('DELETE /mcp returns 405', async () => {
    const res = await fetch(`${harness.url}/mcp`, { method: 'DELETE' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('POST, OPTIONS')
  })

  test('legacy /sse is removed (404)', async () => {
    const res = await fetch(`${harness.url}/sse`)
    expect(res.status).toBe(404)
  })

  test('legacy /messages is removed (404)', async () => {
    const res = await fetch(`${harness.url}/messages?sessionId=foo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(res.status).toBe(404)
  })
})

describe('Body limit', () => {
  test('valid JSON above SDK 100kb default but under our limit succeeds', async () => {
    const harness = await start({ maxRequestBodySize: '500kb' })
    try {
      const padded = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'test', version: '1', pad: 'x'.repeat(150_000) },
        },
      })
      expect(padded.length).toBeGreaterThan(100_000)
      const res = await fetch(`${harness.url}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
        body: padded,
      })
      expect(res.status).toBe(200)
    } finally {
      await harness.close()
    }
  })

  test('malformed JSON returns 400 with JSON-RPC envelope', async () => {
    const harness = await start({})
    try {
      const res = await fetch(`${harness.url}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
        body: '{not json',
      })
      expect(res.status).toBe(400)
      const json = (await res.json()) as {
        jsonrpc: string
        error: { code: number }
      }
      expect(json.jsonrpc).toBe('2.0')
      expect(json.error.code).toBe(-32700)
    } finally {
      await harness.close()
    }
  })

  test('oversized body returns 413 with JSON-RPC envelope', async () => {
    const harness = await start({ maxRequestBodySize: '50kb' })
    try {
      const padded = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { x: 'x'.repeat(100_000) },
      })
      const res = await fetch(`${harness.url}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
        body: padded,
      })
      expect(res.status).toBe(413)
      const json = (await res.json()) as {
        jsonrpc: string
        error: { code: number }
      }
      expect(json.jsonrpc).toBe('2.0')
      expect(json.error.code).toBe(-32700)
    } finally {
      await harness.close()
    }
  })
})

describe('Rate limit', () => {
  test('returns JSON-RPC 429 once budget is exhausted', async () => {
    const harness = await start({
      rateLimitMax: 2,
      rateLimitWindowMs: 60_000,
    })
    try {
      const send = () =>
        fetch(`${harness.url}/mcp`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: ACCEPT_BOTH },
          body: INIT_BODY,
        })
      const r1 = await send()
      expect(r1.status).toBe(200)
      const r2 = await send()
      expect(r2.status).toBe(200)
      const r3 = await send()
      expect(r3.status).toBe(429)
      const json = (await r3.json()) as {
        jsonrpc: string
        error: { code: number; message: string }
      }
      expect(json.jsonrpc).toBe('2.0')
      expect(json.error.code).toBe(-32029)
    } finally {
      await harness.close()
    }
  })
})

describe('/health', () => {
  test('returns 200 and skips middleware', async () => {
    const harness = await start({})
    try {
      const res = await fetch(`${harness.url}/health`)
      expect(res.status).toBe(200)
      const json = (await res.json()) as { ok: boolean; name: string }
      expect(json.ok).toBe(true)
      expect(json.name).toBe('altitrace')
    } finally {
      await harness.close()
    }
  })
})
