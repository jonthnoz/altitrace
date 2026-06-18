import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod/v4'
import { findDocumentationEntry } from '../docs/registry.js'
import { stringifyJson } from '../json.js'
import { fetchInputShape } from '../schemas.js'

const fetchOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  text: z.string(),
  mimeType: z.string(),
})

export function registerFetchTool(server: McpServer): void {
  server.registerTool(
    'fetch',
    {
      title: 'Fetch Altitrace Documentation',
      description:
        'Fetch one Altitrace documentation, schema, guide, or example item by id. This does not execute simulations.',
      inputSchema: fetchInputShape,
      outputSchema: fetchOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (input) => {
      const entry = findDocumentationEntry(input.id)
      if (!entry) {
        const output = {
          id: input.id,
          title: 'Not Found',
          url: `altitrace://not-found/${input.id}`,
          text: `No Altitrace documentation item found for id: ${input.id}`,
          mimeType: 'text/plain',
        }

        return {
          isError: true,
          content: [{ type: 'text', text: stringifyJson(output) }],
          structuredContent: output,
        }
      }

      const output = {
        id: entry.id,
        title: entry.title,
        url: entry.uri,
        text: entry.content,
        mimeType: entry.mimeType,
      }

      return {
        content: [{ type: 'text', text: stringifyJson(output) }],
        structuredContent: output,
      }
    },
  )
}
