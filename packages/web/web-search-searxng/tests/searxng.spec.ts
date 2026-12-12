import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mapSearxngResponse, SearxngSearchProvider } from '../src/index.ts'
import type { SearxngSearchOptions } from '../src/index.ts'

const baseOptions: SearxngSearchOptions = {
  baseURL: 'http://127.0.0.1:1',
  timeoutMs: 5_000,
  maxResponseBytes: 1_000_000,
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
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ results: [] }))
  }
  server = createServer((req, res) => { lastUrl = req.url; handler(req, res) })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  base = `http://127.0.0.1:${port}`
})

afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => { resolve() }))
})

function provider(overrides: Partial<SearxngSearchOptions> = {}): SearxngSearchProvider {
  return new SearxngSearchProvider(() => ({ ...baseOptions, baseURL: base, ...overrides }))
}

describe('mapSearxngResponse', () => {
  it('maps results to sources and dedupes by URL', () => {
    const result = mapSearxngResponse({
      results: [
        { url: 'https://a.example/1', title: 'One', content: 'first', publishedDate: '2026-01-01T00:00:00Z' },
        { url: 'https://a.example/1', title: 'One again', content: 'dupe' },
        { title: 'no url' },
        { url: 'https://b.example/2' },
      ],
    })
    expect(result.truncated).toBe(false)
    expect(result.sources).toEqual([
      { url: 'https://a.example/1', title: 'One', snippet: 'first', publishedAt: '2026-01-01T00:00:00Z' },
      { url: 'https://b.example/2' },
    ])
  })

  it('tolerates a missing results array', () => {
    expect(mapSearxngResponse({}).sources).toEqual([])
  })
})

describe('SearxngSearchProvider', () => {
  it('is available with a valid base URL and not with an invalid one', () => {
    expect(provider().available()).toBe(true)
    expect(new SearxngSearchProvider(() => ({ ...baseOptions, baseURL: 'not a url' })).available()).toBe(false)
    expect(new SearxngSearchProvider(() => ({ ...baseOptions, baseURL: 'ftp://x' })).available()).toBe(false)
  })

  it('queries /search with format=json and maps the response', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        results: [{ url: 'https://a.example/', title: 'A', content: 'alpha' }],
      }))
    }
    const result = await provider().search({ query: 'hello world' })
    expect(lastUrl).toBe('/search?q=hello+world&format=json')
    expect(result.sources).toEqual([{ url: 'https://a.example/', title: 'A', snippet: 'alpha' }])
  })

  it('forwards categories, engines, and language when configured', async () => {
    await provider({ categories: 'general', engines: 'google,duckduckgo', language: 'en' }).search({ query: 'x' })
    expect(lastUrl).toBe('/search?q=x&format=json&categories=general&engines=google%2Cduckduckgo&language=en')
  })

  it('fails a non-2xx response as WEB_PROVIDER_ERROR', async () => {
    handler = (_req, res) => { res.writeHead(503); res.end('busy') }
    await expect(provider().search({ query: 'x' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }),
    )
  })

  it('names the json-format misconfiguration on a non-JSON response', async () => {
    handler = (_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html></html>') }
    await expect(provider().search({ query: 'x' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR', message: expect.stringContaining('json') }),
    )
  })

  it('reports a stopped instance as WEB_PROVIDER_ERROR, not a crash', async () => {
    const stopped = new SearxngSearchProvider(() => ({ ...baseOptions, baseURL: 'http://127.0.0.1:1' }))
    await expect(stopped.search({ query: 'x' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }),
    )
  })

  it('honors the caller abort signal', async () => {
    handler = (_req, res) => { setTimeout(() => { res.writeHead(200); res.end('{}') }, 5_000) }
    const controller = new AbortController()
    const pending = provider().search({ query: 'x' }, controller.signal)
    controller.abort()
    await expect(pending).rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
  })
})

describe('plugin registration', () => {
  it('registers the provider and serves a search through ctx.web', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { default: WebRuntime } = await import('@deepseek-ai/dsh-web')
    const plugin = await import('../src/index.ts')
    const ctx = new Context()
    await ctx.plugin(WebRuntime, { searchProvider: 'searxng' })
    const fiber = await ctx.plugin(plugin, { baseURL: base })
    await expect(ctx.web.search({ query: 'x' })).resolves.toMatchObject({ sources: [] })
    await fiber.dispose()
    await expect(ctx.web.search({ query: 'x' })).rejects.toThrow(
      expect.objectContaining({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' }),
    )
  })

  it('rejects a non-positive timeoutMs at configuration time', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { default: WebRuntime } = await import('@deepseek-ai/dsh-web')
    const plugin = await import('../src/index.ts')
    const ctx = new Context()
    await ctx.plugin(WebRuntime, {})
    await expect(ctx.plugin(plugin, { timeoutMs: -1 })).rejects.toThrow(/timeoutMs/)
  })
})
