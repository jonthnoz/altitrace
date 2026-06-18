import type { AltitraceClientConfig } from '@altitrace/sdk'
import { AltitraceClient } from '@altitrace/sdk/client/altitrace'
import type { AltitraceMcpConfig } from './config.js'

export function createAltitraceClient(config: AltitraceMcpConfig) {
  const clientConfig: AltitraceClientConfig = {
    baseUrl: config.baseUrl,
    timeout: config.timeoutMs,
    debug: config.debug,
    userAgent: '@altitrace/mcp/0.1.0',
  }

  return new AltitraceClient(clientConfig)
}
