import { describe, expect, it } from 'vitest'
import { ControlRegistry, guardBrowserTool, hostMatches } from '../src/index.ts'

describe('ControlRegistry', () => {
  it('lets the agent act on a fresh tab', () => {
    const c = new ControlRegistry()
    c.open('t1')
    c.beginTurn()
    expect(c.admit('t1')).toEqual({ ok: true })
  })

  it('refuses unknown tabs', () => {
    expect(new ControlRegistry().admit('nope')).toMatchObject({ ok: false, reason: 'tab-not-found' })
  })

  it('stops the agent on take over and keeps it out for the rest of that turn after hand back', () => {
    let t = 1000
    const c = new ControlRegistry({ now: () => t })
    c.open('t1')
    c.beginTurn()
    expect(c.takeOver('t1')).toBe(true)
    expect(c.admit('t1')).toMatchObject({ ok: false, reason: 'human-has-control' })
    t += 12_000
    expect(c.get('t1')?.heldMs).toBe(12_000)
    const back = c.handBack('t1', '  tried the login, button does nothing ')
    expect(back).toEqual({ note: 'tried the login, button does nothing', heldMs: 12_000 })
    expect(c.admit('t1')).toMatchObject({ ok: false, reason: 'human-has-control' })
    c.beginTurn()
    expect(c.admit('t1')).toEqual({ ok: true })
  })

  it('delivers the hand-back note once', () => {
    const c = new ControlRegistry()
    c.open('t1'); c.takeOver('t1'); c.handBack('t1', 'check the footer')
    expect(c.consumeNote()?.note).toBe('check the footer')
    expect(c.consumeNote()).toBeUndefined()
  })

  it('ignores hand back when the agent already drives, and take over of an unknown tab', () => {
    const c = new ControlRegistry()
    c.open('t1')
    expect(c.handBack('t1')).toBeUndefined()
    expect(c.takeOver('zzz')).toBe(false)
  })

  it('keeps subagents out unless allowed', () => {
    const off = new ControlRegistry(); off.open('t')
    expect(off.admit('t', 'subagent')).toMatchObject({ ok: false, reason: 'subagents-disabled' })
    const on = new ControlRegistry({ allowSubagents: true }); on.open('t')
    expect(on.admit('t', 'subagent')).toEqual({ ok: true })
  })

  it('blocks sign-in and payment hosts, odd schemes, and unapproved origins', () => {
    const c = new ControlRegistry({ allowOrigins: ['example.com', '*.dev.test'] }); c.open('t')
    expect(c.admit('t', 'agent', 'https://accounts.google.com/x')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'https://shop.paypal.com/')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'file:///etc/passwd')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'javascript:alert(1)')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'not a url')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'https://other.org/')).toMatchObject({ reason: 'blocked-origin' })
    expect(c.admit('t', 'agent', 'https://example.com/a')).toEqual({ ok: true })
    expect(c.admit('t', 'agent', 'https://a.dev.test/')).toEqual({ ok: true })
  })

  it('matches wildcard hosts on dot boundaries only', () => {
    expect(hostMatches('evilpaypal.com', '*.paypal.com')).toBe(false)
    expect(hostMatches('www.paypal.com', '*.paypal.com')).toBe(true)
    expect(hostMatches('paypal.com', '*.paypal.com')).toBe(true)
  })
})

describe('guardBrowserTool', () => {
  it('passes non-browser tools and refuses every browser tool, reads included, while the human drives', () => {
    const c = new ControlRegistry(); c.open('t'); c.beginTurn(); c.takeOver('t')
    expect(guardBrowserTool(c, 't', 'read_file')).toEqual({ ok: true })
    expect(guardBrowserTool(c, 't', 'mcp__playwright-mcp__browser_snapshot')).toMatchObject({ ok: false })
    expect(guardBrowserTool(c, 't', 'mcp__playwright-mcp__browser_click')).toMatchObject({ ok: false })
  })

  it('checks the url argument of navigation', () => {
    const c = new ControlRegistry(); c.open('t'); c.beginTurn()
    expect(guardBrowserTool(c, 't', 'mcp__playwright-mcp__browser_navigate', { url: 'https://pay.google.com/' })).toMatchObject({ reason: 'blocked-origin' })
    expect(guardBrowserTool(c, 't', 'mcp__playwright-mcp__browser_navigate', { url: 'http://localhost:3000/' })).toEqual({ ok: true })
  })
})
