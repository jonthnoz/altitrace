# @altitrace/mcp

Official MCP server for Altitrace simulation, gas estimation, and tracing.

## Transports

- `stdio`: for local MCP clients such as Claude Desktop or local agent harnesses.
- `Streamable HTTP`: `POST /mcp` for hosted or remote MCP clients. Stateless mode — every request stands alone, no session pinning required.

`/health` is a plain HTTP health endpoint. It is intentionally not exposed as an MCP tool because MCP clients can already discover tools, resources, and prompts through protocol methods.

## Local Development

```sh
bun install
bun run --filter @altitrace/mcp dev:stdio
bun run --filter @altitrace/mcp dev:http
```

The HTTP server defaults to `http://127.0.0.1:8787`.

Useful environment variables:

- `NODE_ENV`: Deployment environment. Accepts `development`, `dev`, `production`, `prod`, `test`. Defaults to `development`. Production mode tightens defaults for `ALTITRACE_MCP_ALLOWED_ORIGINS`, `ALTITRACE_MCP_ALLOWED_HOSTS`, and `ALTITRACE_MCP_TRUST_PROXY`.
- `ALTITRACE_BASE_URL`: Altitrace API base URL. Defaults to `https://api.altitrace.reachaltitude.xyz/v1`.
- `ALTITRACE_TIMEOUT_MS`: SDK timeout in milliseconds. Defaults to `60000`.
- `ALTITRACE_DEBUG`: Enable SDK debug logging (verbose request/retry diagnostics from `@altitrace/sdk`). Accepts `1`, `true`, `yes`, `on` (case-insensitive). Defaults to `false`.
- `ALTITRACE_MCP_HOST`: HTTP host. Defaults to `127.0.0.1`.
- `ALTITRACE_MCP_PORT`: HTTP port. Defaults to `8787`.
- `ALTITRACE_MCP_MAX_BODY`: Express JSON body limit. Defaults to `2mb`.
- `ALTITRACE_MCP_ALLOWED_ORIGINS`: comma-separated browser-origin allowlist (e.g. `https://claude.ai,https://chatgpt.com`). Dev default: `*`. Production default: empty (blocks all browser-origin; server-to-server still works). **`*` is rejected at boot when `NODE_ENV=production`.**
- `ALTITRACE_MCP_ALLOWED_HOSTS`: comma-separated allowlist for the `Host` header. Use the public hostname (e.g. `mcp.altitrace.reachaltitude.xyz`), not the bind address — Cloudflare and other reverse proxies preserve the public `Host`. **Required when `NODE_ENV=production`** (regardless of bind interface).
- `ALTITRACE_MCP_RATE_LIMIT_MAX`: requests per window. Defaults to `100`.
- `ALTITRACE_MCP_RATE_LIMIT_WINDOW_MS`: window duration in ms. Defaults to `60000`.
- `ALTITRACE_MCP_TRUST_PROXY`: Express `trust proxy` setting. Use a hop count (e.g. `1` for a single Cloudflare hop), a CIDR, or a named range (`loopback`). Dev default: `false`. Production default: `1`. **The literal value `true` is rejected at boot in any environment** — it trusts every upstream and lets clients spoof `X-Forwarded-For`, defeating IP-keyed rate limits.

### Production deployment

```sh
NODE_ENV=production \
ALTITRACE_MCP_HOST=0.0.0.0 \
ALTITRACE_MCP_ALLOWED_HOSTS=mcp.altitrace.reachaltitude.xyz \
ALTITRACE_MCP_ALLOWED_ORIGINS=https://claude.ai,https://chatgpt.com \
ALTITRACE_MCP_TRUST_PROXY=1 \
bun run start:http
```

### Residual security risk

This server enforces Host-header validation, Origin allowlisting, rate-limiting, and stateless transports — but does **not** require Bearer authentication on `/mcp`. The MCP spec recommends authenticated transports for non-localhost deployments. Treat the current configuration as defense-in-depth against browser-based abuse, not as authorization. Add Bearer auth (mirroring `packages/api/src/middlewares/auth.rs`) if you need to gate access to the simulation backend.

## Tools

- `altitrace_simulate_transaction`: simulate one hypothetical transaction.
- `altitrace_estimate_gas`: estimate gas for one call or a sequential call bundle.
- `altitrace_debug_transaction`: debug an already executed transaction by hash.
- `altitrace_trace_call`: trace a hypothetical call with optional state and block overrides.
- `altitrace_generate_access_list`: generate an access list for one call.
- `altitrace_simulate_bundle`: simulate multiple sequential calls.
- `altitrace_trace_bundle`: trace chained bundles with state context.
- `search` and `fetch`: OpenAI-style documentation discovery helpers. They do not call the Altitrace API.

Tool responses include the full payload in `structuredContent` and a compact preview in `content[0].text` (summary, diagnostics, metadata, plus `resultOmitted: true` and `resultLocation: "structuredContent.result"`). This is a deliberate compatibility tradeoff vs the MCP spec's SHOULD-include-the-serialized-JSON guidance, optimised for LLM-facing tools where multi-MB tool responses are operationally hostile. Modern clients consume `structuredContent`; older clients reading only `content[0].text` see a useful preview plus an explicit pointer to where the full payload lives.

## Resources

- `altitrace://status`
- `altitrace://schema/{name}`
- `altitrace://example/{name}`
- `altitrace://guide/{name}`
- `altitrace://tool/{name}`

Resources are read-only context. Clients discover the populated set via the MCP `resources/list` method, which returns every individual schema, example, guide, and tool URI. Tools perform API-backed actions.

## Prompts

- `debug_failing_transaction`
- `simulate_transaction_before_sending`
- `estimate_gas_cost`
- `test_with_state_override`
- `trace_contract_call`
- `simulate_transaction_bundle`

Prompts are task templates for agents. They guide clients toward the right Altitrace tools and resources without hiding required transaction parameters.

## Manual Verification

Run local checks:

```sh
bun run --filter @altitrace/mcp type-check
bun run --filter @altitrace/mcp lint:check
bun run --filter @altitrace/mcp test
bun run --filter @altitrace/mcp build
```

For Claude Desktop or a local harness, use the stdio command:

```json
{
  "mcpServers": {
    "altitrace": {
      "command": "bun",
      "args": ["run", "--filter", "@altitrace/mcp", "dev:stdio"],
      "env": {
        "ALTITRACE_BASE_URL": "https://api.altitrace.reachaltitude.xyz/v1"
      }
    }
  }
}
```

For hosted clients that require a URL, run the HTTP server and expose it through a temporary HTTPS tunnel during development. Binding to a non-loopback interface requires an explicit `ALTITRACE_MCP_ALLOWED_HOSTS` (the tunnel hostname is what arrives in the public `Host` header):

```sh
ALTITRACE_MCP_HOST=0.0.0.0 \
ALTITRACE_MCP_ALLOWED_HOSTS=your-tunnel.ngrok-free.app,127.0.0.1 \
bun run --filter @altitrace/mcp dev:http
```

Point the client at the tunnel URL plus `/mcp`. Hosted ChatGPT or Claude web connectors generally cannot reach `localhost` directly; use an HTTPS tunnel for development or wait for the server to be deployed on Altitrace infrastructure.
