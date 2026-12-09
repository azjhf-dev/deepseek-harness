import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { writeFileSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { AnnotationTray, ControlRegistry, HandoffBridge, guardBrowserTool, renderPackets, type AnnotationPacket } from '../src/index.ts'

const exe = process.env.DSH_BROWSER_EXECUTABLE
const html = `<!doctype html><title>Cafe</title><body style="margin:0;font:16px sans-serif">
<header><h1 id="hero" class="title big" data-token="s3cret">Single origin</h1></header>
<main><p class="lede">Pour-over &amp; beans</p><input id="pw" type="password" value="hunter2">
<button class="cta" style="margin-top:40px;padding:10px 20px">Pre-order</button></main></body>`

let server: Server, url: string, browser: Browser, page: Page
beforeAll(async () => {
  server = createServer((_req, res) => { res.setHeader('content-type', 'text/html'); res.end(html) })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] })
  page = await browser.newPage({ viewport: { width: 900, height: 600 } })
})
afterAll(async () => { await browser?.close(); server?.close() })

it.skipIf(exe === undefined)('annotates an element and a region into the tray, and refuses the agent while the human drives', async () => {
  const control = new ControlRegistry()
  const tray = new AnnotationTray()
  const packets: AnnotationPacket[] = []
  const shots: number[] = []
  let n = 0
  const bridge = new HandoffBridge(page, {
    control, tray, tabId: 'tab1', newId: () => `ann${++n}`,
    saveScreenshot: async (bytes, mime) => { shots.push(bytes.length); writeFileSync(`/tmp/bh/shot${n}.png`, bytes); return { attachmentId: `att${n}`, mime, bytes: bytes.length } },
    onPacket: p => packets.push(p),
  })
  await page.goto(url)
  await bridge.attach()
  control.beginTurn()

  // Status pill follows the driver.
  expect(guardBrowserTool(control, 'tab1', 'mcp__playwright-mcp__browser_click').ok).toBe(true)
  control.takeOver('tab1'); await bridge.syncStatus()
  expect(guardBrowserTool(control, 'tab1', 'mcp__playwright-mcp__browser_click').ok).toBe(false)
  await page.screenshot({ path: '/tmp/bh/human.png' })

  // Element annotation: hover, click, type the comment, Tab to "Add to composer".
  await bridge.setAnnotating(true)
  const box = (await page.locator('#hero').boundingBox())!
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.screenshot({ path: '/tmp/bh/hover.png' })
  await page.mouse.down(); await page.mouse.up()
  await page.keyboard.type('Title should be bigger')
  await page.screenshot({ path: '/tmp/bh/panel.png' })
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter')
  await expect.poll(() => packets.length, { timeout: 10000 }).toBe(1)
  const el = packets[0]!
  expect(el).toMatchObject({ kind: 'element', selector: '#hero', tag: 'h1', comment: 'Title should be bigger' })
  expect(el.classes).toEqual(['title', 'big'])
  expect(el.attrs).toEqual({ id: 'hero' })
  expect(el.screenshot?.attachmentId).toMatch(/^att/u)

  // Region annotation: drag over the CTA; screenshot is mandatory.
  const cta = (await page.locator('.cta').boundingBox())!
  await page.mouse.move(cta.x - 5, cta.y - 5); await page.mouse.down()
  await page.mouse.move(cta.x + cta.width + 5, cta.y + cta.height + 5, { steps: 4 }); await page.mouse.up()
  await page.keyboard.type('Button looks cramped')
  // The screenshot checkbox is disabled for regions, so Add is one Tab closer.
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter')
  await expect.poll(() => packets.length, { timeout: 10000 }).toBe(2)
  expect(packets[1]).toMatchObject({ kind: 'region', comment: 'Button looks cramped' })
  expect(packets[1]!.screenshot).toBeDefined()
  expect(shots.length).toBe(2)

  // Password input: html and text withheld.
  const pw = (await page.locator('#pw').boundingBox())!
  await page.mouse.move(pw.x + 5, pw.y + 5); await page.mouse.down(); await page.mouse.up()
  await page.keyboard.type('what is this field')
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter')
  await expect.poll(() => packets.length, { timeout: 10000 }).toBe(3)
  expect(packets[2]!.html).toBeUndefined()
  expect(JSON.stringify(packets[2])).not.toContain('hunter2')

  await bridge.setAnnotating(false)
  // Page script cannot be replaced or reached through the page's own globals.
  expect(await page.evaluate('Object.isFrozen(window.__dshAnnotator)')).toBe(true)

  control.handBack('tab1', 'annotated three things'); control.beginTurn(); await bridge.syncStatus()
  const text = renderPackets(tray.drain(), control.consumeNote())
  writeFileSync('/tmp/bh/composer.txt', text)
  expect(text).toContain('<browser-handback')
  expect(text.match(/<browser-annotation /gu)).toHaveLength(3)
  expect(guardBrowserTool(control, 'tab1', 'mcp__playwright-mcp__browser_click').ok).toBe(true)
  await page.screenshot({ path: '/tmp/bh/agent.png' })
})
