import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { FirecrawlLocalFetchProvider, mapScrapeResponse } from '../src/index.ts'
import type { FirecrawlLocalFetchOptions } from '../src/index.ts'

const baseOptions: FirecrawlLocalFetchOptions = {
  baseURL: 'http://127.0.0.1:1',
  timeoutMs: 5_000,
  maxBodyChars: 100_000,
  maxResponseBytes: 5_000_000,
  userAgent: 'test-agent/1.0',
  allowCloudFallback: false,
}

type Handler = (req: IncomingMessage, res: ServerResponse, body: string) => void

let server: Server
let base: string
let handler: Handler
let lastRequest: { url?: string; body?: string } | undefined

beforeEach(async () => {
  lastRequest = undefined
  handler = (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ success: true, data: { markdown: '# Hi', metadata: { statusCode: 200 } } }))
  }
  server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      lastRequest = { url: req.url, body: Buffer.concat(chunks).toString('utf8') }
      handler(req, res, lastRequest.body)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  base = `http://127.0.0.1:${port}`
})

afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => { resolve() }))
})

function provider(overrides: Partial<FirecrawlLocalFetchOptions> = {}): FirecrawlLocalFetchProvider {
  return new FirecrawlLocalFetchProvider(() => ({ ...baseOptions, baseURL: base, ...overrides }))
}

describe('mapScrapeResponse', () => {
  it('maps markdown and metadata to a text result', () => {
    const result = mapScrapeResponse(
      { success: true, data: { markdown: '# Title', metadata: { statusCode: 201, url: 'https://a.example/final' } } },
      'https://a.example/',
      100_000,
      false,
    )
    expect(result).toEqual({
      url: 'https://a.example/final',
      statusCode: 201,
      body: { kind: 'text', content: '# Title' },
      truncated: false,
    })
  })

  it('truncates an over-long markdown body', () => {
    const result = mapScrapeResponse(
      { success: true, data: { markdown: 'x'.repeat(20) } },
      'https://a.example/',
      10,
      false,
    )
    expect(result.truncated).toBe(true)
    expect(result.body).toEqual({ kind: 'text', content: 'x'.repeat(10) })
    expect(result.statusCode).toBe(200)
  })

  it('fails an unsuccessful scrape as WEB_PROVIDER_ERROR', () => {
    expect(() => mapScrapeResponse({ success: false, error: 'nope' }, 'https://a.example/', 100, false))
      .toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR', message: expect.stringContaining('nope') }))
  })

  it('fails a blocked page as WEB_FETCH_BLOCKED', () => {
    expect(() => mapScrapeResponse(
      { success: true, data: { markdown: '', warning: 'blocked by site', metadata: { blocked: true } } },
      'https://a.example/',
      100,
      false,
    )).toThrow(expect.objectContaining({ code: 'WEB_FETCH_BLOCKED', message: expect.stringContaining('blocked by site') }))
  })

  it('refuses a cloud-served page unless allowCloudFallback is set', () => {
    const response = { success: true, data: { markdown: '# Hi', metadata: { source: 'firecrawl-cloud' } } } as const
    expect(() => mapScrapeResponse(response, 'https://a.example/', 100, false))
      .toThrow(expect.objectContaining({ code: 'WEB_CLOUD_FALLBACK' }))
    expect(mapScrapeResponse(response, 'https://a.example/', 100, true).body)
      .toEqual({ kind: 'text', content: '# Hi' })
  })

  it('fails a response without markdown as WEB_PROVIDER_ERROR', () => {
    expect(() => mapScrapeResponse({ success: true, data: { warning: 'skipped' } }, 'https://a.example/', 100, false))
      .toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR', message: expect.stringContaining('skipped') }))
  })
})

describe('FirecrawlLocalFetchProvider', () => {
  it('POSTs the scrape request to /v2/scrape', async () => {
    const result = await provider().fetch({ url: 'https://example.com/page' })
    expect(lastRequest?.url).toBe('/v2/scrape')
    expect(JSON.parse(lastRequest?.body ?? '{}')).toEqual({ url: 'https://example.com/page', formats: ['markdown'] })
    expect(result.body).toEqual({ kind: 'text', content: '# Hi' })
  })

  it('fails a non-2xx server response as WEB_PROVIDER_ERROR', async () => {
    handler = (_req, res) => { res.writeHead(500); res.end('boom') }
    await expect(provider().fetch({ url: 'https://example.com' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }),
    )
  })

  it('reports a stopped server as WEB_PROVIDER_ERROR, not a crash', async () => {
    const stopped = new FirecrawlLocalFetchProvider(() => ({ ...baseOptions, baseURL: 'http://127.0.0.1:1' }))
    await expect(stopped.fetch({ url: 'https://example.com' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }),
    )
  })

  it('is available with a valid base URL and not with an invalid one', () => {
    expect(provider().available()).toBe(true)
    expect(new FirecrawlLocalFetchProvider(() => ({ ...baseOptions, baseURL: 'not a url' })).available()).toBe(false)
  })

  it('honors the caller abort signal', async () => {
    handler = (_req, res) => { setTimeout(() => { res.writeHead(200); res.end('{}') }, 5_000) }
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
    await ctx.plugin(WebRuntime, { fetchProvider: 'firecrawl-local' })
    const fiber = await ctx.plugin(plugin, { baseURL: base })
    await expect(ctx.web.fetch({ url: 'https://example.com' })).resolves.toMatchObject({
      statusCode: 200,
      body: { kind: 'text', content: '# Hi' },
    })
    await fiber.dispose()
    await expect(ctx.web.fetch({ url: 'https://example.com' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' }),
    )
  })

  it('rejects a non-positive maxBodyChars at configuration time', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { default: WebRuntime } = await import('@deepseek-ai/dsh-web')
    const plugin = await import('../src/index.ts')
    const ctx = new Context()
    await ctx.plugin(WebRuntime, {})
    await expect(ctx.plugin(plugin, { maxBodyChars: 0 })).rejects.toThrow(/maxBodyChars/)
  })
})
