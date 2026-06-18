import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod/v4'
import { searchDocumentation } from '../docs/registry.js'
import { stringifyJson } from '../json.js'
import { searchInputShape } from '../schemas.js'

const searchOutputSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      url: z.string(),
      text: z.string(),
    }),
  ),
})

export function registerSearchTool(server: McpServer): void {
  server.registerTool(
    'search',
    {
      title: 'Search Altitrace Documentation',
      description:
        'Search Altitrace MCP schemas, guides, examples, and tool documentation. This does not execute simulations.',
      inputSchema: searchInputShape,
      outputSchema: searchOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (input) => {
      const output = {
        results: searchDocumentation(input.query).map((entry) => ({
          id: entry.id,
          title: entry.title,
          url: entry.uri,
          text: entry.summary,
        })),
      }

      return {
        content: [{ type: 'text', text: stringifyJson(output) }],
        structuredContent: output,
      }
    },
  )
}
