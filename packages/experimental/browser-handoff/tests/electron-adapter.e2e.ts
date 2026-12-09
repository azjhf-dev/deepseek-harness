import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { chromium, type Browser, type CDPSession, type Page } from 'playwright-core'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { AnnotationTray, ControlRegistry, DebuggerPage, HandoffBridge, type AnnotationPacket, type DebuggerLike } from '../src/index.ts'

const exe = process.env.DSH_BROWSER_EXECUTABLE
const html = `<!doctype html><title>T</title><body style="margin:0;font:16px sans-serif"><h1 id="hero" style="margin:20px">Hello</h1></body>`

/** Wrap a Playwright CDPSession in the Electron `webContents.debugger` shape, so the adapter runs against real Chrome. */
function asDebugger(session: CDPSession): DebuggerLike {
  const listeners = new Map<(...a: never[]) => unknown, (p: unknown) => void>()
  let attached = true
  return {
    isAttached: () => attached,
    attach: () => { attached = true },
    sendCommand: (method, params) => (session as unknown as { send(m: string, p?: unknown): Promise<unknown> }).send(method, params),
    on: (_e, listener) => {
      const wrap = (params: unknown): void => listener(undefined, 'Runtime.bindingCalled', params)
      listeners.set(listener as never, wrap)
      ;(session as unknown as { on(e: string, f: (p: unknown) => void): void }).on('Runtime.bindingCalled', wrap)
    },
    removeListener: (_e, listener) => {
      const wrap = listeners.get(listener as never)
      if (wrap !== undefined) (session as unknown as { off(e: string, f: (p: unknown) => void): void }).off('Runtime.bindingCalled', wrap)
    },
  }
}

let server: Server, url: string, browser: Browser, page: Page
beforeAll(async () => {
  server = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end(html) })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] })
  page = await browser.newPage({ viewport: { width: 800, height: 500 } })
})
afterAll(async () => { await browser?.close(); server?.close() })

it.skipIf(exe === undefined)('DebuggerPage drives the bridge over raw CDP and rejects forged binding calls', async () => {
  const session = await page.context().newCDPSession(page)
  const adapter = new DebuggerPage(asDebugger(session), { url: () => page.url() })
  const tray = new AnnotationTray()
  const packets: AnnotationPacket[] = []
  let n = 0
  const bridge = new HandoffBridge(adapter, {
    control: new ControlRegistry(), tray, tabId: 't', newId: () => `a${++n}`,
    saveScreenshot: async (bytes, mime) => ({ attachmentId: `s${n}`, mime, bytes: bytes.length }),
    onPacket: p => packets.push(p),
  })
  await page.goto(url)
  await bridge.attach()
  await bridge.setAnnotating(true)

  // Page JS calls the binding directly without the nonce: ignored.
  await page.evaluate(() => (window as unknown as { __dshAnnotate(s: string): void }).__dshAnnotate(JSON.stringify({ type: 'annotation', raw: { comment: 'forged' } })))
  await new Promise(r => setTimeout(r, 200))
  expect(tray.list().length).toBe(0); expect(packets.length).toBe(0)

  const box = (await page.locator('#hero').boundingBox())!
  await page.mouse.move(box.x + 5, box.y + 5)
  await page.mouse.down(); await page.mouse.up()
  await page.keyboard.type('make bigger')
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter')
  await expect.poll(() => packets.length, { timeout: 5000 }).toBe(1)
  expect(packets[0]!.comment).toBe('make bigger')
  expect(packets[0]!.screenshot?.bytes).toBeGreaterThan(500)
  adapter.disconnect()
})
