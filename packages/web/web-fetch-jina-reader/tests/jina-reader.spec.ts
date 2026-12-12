import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { JinaReaderFetchProvider } from '../src/index.ts'
import type { JinaReaderFetchOptions } from '../src/index.ts'

const baseOptions: JinaReaderFetchOptions = {
  baseURL: 'http://127.0.0.1:1',
  timeoutMs: 5_000,
  maxBodyChars: 100_000,
  maxResponseBytes: 5_000_000,
  userAgent: 'test-agent/1.0',
}

type Handler = (req: IncomingMessage, res: ServerResponse) => void

let server: Server
let base: string
let handler: Handler
let lastUrl: string | undefined

beforeEach(async () => {
  lastUrl = undefined
  handler = (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('# Example\n\nSome markdown.')
  }
  server = createServer((req, res) => { lastUrl = req.url; handler(req, res) })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  base = `http://127.0.0.1:${port}`
})

afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => { resolve() }))
})

function provider(overrides: Partial<JinaReaderFetchOptions> = {}): JinaReaderFetchProvider {
  return new JinaReaderFetchProvider(() => ({ ...baseOptions, baseURL: base, ...overrides }))
}

describe('JinaReaderFetchProvider', () => {
  it('GETs the Reader with the target URL as the path and maps markdown', async () => {
    const result = await provider().fetch({ url: 'https://example.com/page' })
    expect(lastUrl).toBe('/https://example.com/page')
    expect(result).toEqual({
      url: 'https://example.com/page',
      statusCode: 200,
      body: { kind: 'text', content: '# Example\n\nSome markdown.' },
      truncated: false,
    })
  })

  it('keeps a non-2xx upstream status as resource state, not an error', async () => {
    handler = (_req, res) => { res.writeHead(451, { 'content-type': 'text/plain' }); res.end('unavailable') }
    const result = await provider().fetch({ url: 'https://example.com' })
    expect(result.statusCode).toBe(451)
    expect(result.body).toEqual({ kind: 'text', content: 'unavailable' })
  })

  it('truncates an over-long body', async () => {
    handler = (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('x'.repeat(200)) }
    const result = await provider({ maxBodyChars: 50 }).fetch({ url: 'https://example.com' })
    expect(result.truncated).toBe(true)
    expect(result.body).toEqual({ kind: 'text', content: 'x'.repeat(50) })
  })

  it('reports a stopped Reader as WEB_PROVIDER_ERROR, not a crash', async () => {
    const stopped = new JinaReaderFetchProvider(() => ({ ...baseOptions, baseURL: 'http://127.0.0.1:1' }))
    await expect(stopped.fetch({ url: 'https://example.com' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }),
    )
  })

  it('is available with a valid base URL and not with an invalid one', () => {
    expect(provider().available()).toBe(true)
    expect(new JinaReaderFetchProvider(() => ({ ...baseOptions, baseURL: 'not a url' })).available()).toBe(false)
  })

  it('honors the caller abort signal', async () => {
    handler = (_req, res) => { setTimeout(() => { res.writeHead(200); res.end('') }, 5_000) }
    const controller = new AbortController()
    const pending = provider().fetch({ url: 'https://example.com' }, controller.signal)
    controller.abort()
    await expect(pending).rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
  })
})

describe('plugin registration', () => {
  it('registers the provider and serves a fetch through ctx.web', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { default: WebRuntime } = await import('@deepseek-ai/dsh-web')
    const plugin = await import('../src/index.ts')
    const ctx = new Context()
    await ctx.plugin(WebRuntime, { fetchProvider: 'jina-reader' })
    const fiber = await ctx.plugin(plugin, { baseURL: base })
    await expect(ctx.web.fetch({ url: 'https://example.com/page' })).resolves.toMatchObject({
      statusCode: 200,
      body: { kind: 'text' },
    })
    await fiber.dispose()
    await expect(ctx.web.fetch({ url: 'https://example.com/page' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' }),
    )
  })
})
