import {
  type McpServer,
  ResourceTemplate,
} from '@modelcontextprotocol/sdk/server/mcp.js'
import {
  ErrorCode,
  McpError,
  type Resource,
} from '@modelcontextprotocol/sdk/types.js'
import type { AltitraceMcpConfig } from './config.js'
import {
  type DocumentationKind,
  DOCUMENTATION_ENTRIES,
  findDocumentationEntry,
} from './docs/registry.js'
import { stringifyJson } from './json.js'

export function buildResourceList(kind: DocumentationKind): Resource[] {
  const prefix = `${kind}:`
  return DOCUMENTATION_ENTRIES.filter((entry) => entry.kind === kind).map(
    (entry) => ({
      uri: entry.uri,
      name: entry.id.slice(prefix.length),
      title: entry.title,
      description: entry.summary,
      mimeType: entry.mimeType,
    }),
  )
}

export function registerAltitraceResources(
  server: McpServer,
  config: AltitraceMcpConfig,
): void {
  server.registerResource(
    'status',
    'altitrace://status',
    {
      title: 'Altitrace MCP Status',
      description: 'Configured Altitrace MCP server status metadata.',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: stringifyJson({
            ok: true,
            name: config.name,
            version: config.version,
            baseUrl: config.baseUrl,
          }),
        },
      ],
    }),
  )

  for (const guide of DOCUMENTATION_ENTRIES.filter(
    (entry) => entry.kind === 'guide',
  )) {
    const name = guide.id.slice('guide:'.length)
    server.registerResource(
      name,
      guide.uri,
      {
        title: guide.title,
        description: guide.summary,
        mimeType: guide.mimeType,
      },
      async (uri) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: guide.mimeType,
            text: guide.content,
          },
        ],
      }),
    )
  }

  server.registerResource(
    'schema',
    new ResourceTemplate('altitrace://schema/{name}', {
      list: async () => ({ resources: buildResourceList('schema') }),
      complete: {
        name: (value) => completeResourceName('schema', value),
      },
    }),
    {
      title: 'Altitrace Schema',
      description: 'Fetch an Altitrace schema by name.',
      mimeType: 'application/json',
    },
    async (uri, variables) =>
      readDocumentationTemplate(uri, variables.name, 'schema'),
  )

  server.registerResource(
    'example',
    new ResourceTemplate('altitrace://example/{name}', {
      list: async () => ({ resources: buildResourceList('example') }),
      complete: {
        name: (value) => completeResourceName('example', value),
      },
    }),
    {
      title: 'Altitrace Example',
      description: 'Fetch an Altitrace example by name.',
      mimeType: 'application/json',
    },
    async (uri, variables) =>
      readDocumentationTemplate(uri, variables.name, 'example'),
  )

  server.registerResource(
    'tool',
    new ResourceTemplate('altitrace://tool/{name}', {
      list: async () => ({ resources: buildResourceList('tool') }),
    }),
    {
      title: 'Altitrace Tool Reference',
      description: 'Fetch available documentation for an Altitrace MCP tool.',
      mimeType: 'text/markdown',
    },
    async (uri, variables) =>
      readDocumentationTemplate(uri, variables.name, 'tool'),
  )
}

export function readDocumentationTemplate(
  uri: URL,
  nameValue: string | string[] | undefined,
  expectedKind: DocumentationKind,
) {
  const name = Array.isArray(nameValue) ? nameValue[0] : nameValue
  const entry = name ? findDocumentationEntry(name) : undefined

  if (!entry || entry.kind !== expectedKind) {
    throw new McpError(
      ErrorCode.InvalidParams,
      `Altitrace ${expectedKind} resource not found: ${name}`,
    )
  }

  return {
    contents: [
      {
        uri: uri.href,
        mimeType: entry.mimeType,
        text: entry.content,
      },
    ],
  }
}

export function completeResourceName(
  kind: DocumentationKind,
  value: string,
): string[] {
  const prefix = `${kind}:`
  return DOCUMENTATION_ENTRIES.filter(
    (entry) =>
      entry.kind === kind && entry.id.slice(prefix.length).startsWith(value),
  ).map((entry) => entry.id.slice(prefix.length))
}
