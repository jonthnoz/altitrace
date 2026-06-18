import {
  hostHeaderValidation,
  localhostHostValidation,
} from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import cors from 'cors'
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import rateLimit from 'express-rate-limit'
import type { AltitraceMcpConfig } from './config.js'
import { stringifyJson } from './json.js'
import { createAltitraceMcpServer } from './server.js'

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1']

export function buildApp(config: AltitraceMcpConfig): express.Express {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.trustProxy)

  // Host-header validation (DNS rebinding guard).
  // Production fail-closed: explicit allowedHosts required regardless of bind
  // host — a prod reverse-proxy can bind 127.0.0.1 yet receive public Host headers.
  if (config.allowedHosts && config.allowedHosts.length > 0) {
    app.use(hostHeaderValidation(config.allowedHosts))
  } else if (config.environment === 'production') {
    throw new Error(
      'ALTITRACE_MCP_ALLOWED_HOSTS is required when NODE_ENV=production',
    )
  } else if (LOOPBACK_HOSTS.includes(config.host)) {
    app.use(localhostHostValidation())
  } else {
    throw new Error(
      'ALTITRACE_MCP_ALLOWED_HOSTS must be set when binding to a non-loopback interface',
    )
  }

  app.get('/health', (_req, res) => {
    res
      .status(200)
      .type('application/json')
      .send(
        stringifyJson({
          ok: true,
          name: config.name,
          version: config.version,
          baseUrl: config.baseUrl,
        }),
      )
  })

  app.use('/mcp', buildMcpRouter(config))

  return app
}

function buildMcpRouter(config: AltitraceMcpConfig): express.Router {
  const router = express.Router()

  // 1. Origin guard FIRST — covers OPTIONS preflight too.
  //    Must precede cors() because cors() short-circuits OPTIONS via res.end()
  //    (cors/lib/index.js:163-181, default preflightContinue:false).
  router.use(originGuard(config.allowedOrigins))

  // 2. CORS — runs AFTER guard. Methods reflect what the server actually
  //    serves (stateless mode: only POST + OPTIONS).
  const corsOrigin = config.allowedOrigins.includes('*')
    ? true
    : config.allowedOrigins
  router.use(
    cors({
      origin: corsOrigin,
      methods: ['POST', 'OPTIONS'],
      allowedHeaders: [
        'content-type',
        'mcp-session-id',
        'mcp-protocol-version',
        'authorization',
      ],
      exposedHeaders: ['mcp-session-id'],
      maxAge: 3600,
    }),
  )

  // 3. Rate-limit BEFORE the body parser so parser DoS is bounded.
  //    `validate` defaults are fine: trust proxy is never `true` (rejected at
  //    boot in readTrustProxy), so express-rate-limit's permissive guard never
  //    throws.
  router.use(
    rateLimit({
      windowMs: config.rateLimitWindowMs,
      limit: config.rateLimitMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) => {
        res
          .status(429)
          .type('application/json')
          .send(
            stringifyJson({
              jsonrpc: '2.0',
              error: { code: -32029, message: 'Too Many Requests' },
              id: null,
            }),
          )
      },
    }),
  )

  // 4. Body parser, scoped to /mcp.
  router.use(express.json({ limit: config.maxRequestBodySize }))

  // 5. Stateless POST handler — per-request transport, no session map.
  //    Omitting `sessionIdGenerator` enables stateless mode per the SDK
  //    (streamableHttp.d.ts:38). Passing `undefined` explicitly clashes with
  //    exactOptionalPropertyTypes; absence has identical runtime semantics.
  router.post('/', async (req, res) => {
    const server = createAltitraceMcpServer(config)
    const transport = new StreamableHTTPServerTransport({
      enableJsonResponse: true,
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    try {
      await server.connect(transport as Transport)
      await transport.handleRequest(req, res, req.body)
    } catch (err) {
      handleHttpError(res, err)
    }
  })

  // 6. 405 for any other method on /mcp.
  router.all('/', (_req, res) => {
    res.set('Allow', 'POST, OPTIONS').status(405).end()
  })

  // 7. JSON-RPC body-parser error middleware.
  router.use(
    (
      err: NodeJS.ErrnoException & { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction,
    ) => {
      if (res.headersSent) return next(err)
      if (
        err.type === 'entity.too.large' ||
        err.type === 'entity.parse.failed'
      ) {
        sendJsonRpcError(res, err.status ?? 400, -32700, err.message)
        return
      }
      next(err)
    },
  )

  return router
}

function originGuard(allowed: string[]) {
  const allowAny = allowed.includes('*')
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin
    if (!origin) {
      next()
      return
    }
    if (allowAny || allowed.includes(origin)) {
      next()
      return
    }
    res
      .status(403)
      .type('application/json')
      .send(
        stringifyJson({
          jsonrpc: '2.0',
          error: { code: -32000, message: `Origin not allowed: ${origin}` },
          id: null,
        }),
      )
  }
}

function sendJsonRpcError(
  res: Response,
  statusCode: number,
  code: number,
  message: string,
): void {
  res
    .status(statusCode)
    .type('application/json')
    .send(
      stringifyJson({
        jsonrpc: '2.0',
        error: { code, message },
        id: null,
      }),
    )
}

function handleHttpError(res: Response, error: unknown): void {
  if (res.headersSent) {
    res.end()
    return
  }
  const message = error instanceof Error ? error.message : String(error)
  sendJsonRpcError(res, 500, -32603, message)
}
