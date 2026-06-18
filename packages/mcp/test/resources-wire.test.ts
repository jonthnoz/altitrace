import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, test } from 'bun:test'
import type { AltitraceMcpConfig } from '../src/config.js'
import { createAltitraceMcpServer } from '../src/server.js'

const TEST_CONFIG: AltitraceMcpConfig = {
  name: 'altitrace',
  version: '0.0.0-test',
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

describe('resources/list wire shape', () => {
  test('omits deleted aggregates and emits bare-slug names for guides', async () => {
    const server = createAltitraceMcpServer(TEST_CONFIG)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'altitrace-mcp-test', version: '0.0.0' })

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ])

    try {
      const { resources } = await client.listResources()
      const uris = resources.map((r) => r.uri)

      expect(uris).not.toContain('altitrace://schemas')
      expect(uris).not.toContain('altitrace://examples')

      expect(uris).toContain('altitrace://status')
      expect(uris).toContain('altitrace://schema/transaction-call')
      expect(uris).toContain('altitrace://example/simulate-erc20-transfer')
      expect(uris).toContain('altitrace://guide/debugging')
      expect(uris).toContain('altitrace://tool/altitrace_simulate_transaction')

      const guides = resources.filter((r) =>
        r.uri.startsWith('altitrace://guide/'),
      )
      expect(guides.length).toBeGreaterThan(0)
      for (const g of guides) {
        expect(g.name).not.toContain(':')
      }
    } finally {
      await client.close()
      await server.close()
    }
  })
})
