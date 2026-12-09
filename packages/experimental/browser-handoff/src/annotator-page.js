/* In-page annotator for the dsh built-in browser. Injected with addInitScript.
 * Talks to the host only through window.__dshAnnotate(jsonString), a binding the host exposes.
 * No network, no eval, no storage. Its UI lives in a closed shadow root. */
(() => {
  if (window.__dshAnnotator) return
  const HOST_ID = 'dsh-annotator-host'
  const NONCE = '__DSH_NONCE__'
  const post = (msg) => { try { msg.n = NONCE; return window.__dshAnnotate && window.__dshAnnotate(JSON.stringify(msg)) } catch { /* binding gone */ } }
  let active = false, drag = null, hovered = null, pending = null, status = 'agent'
  const host = document.createElement('div')
  host.id = HOST_ID
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none'
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = `<style>
    .box{position:fixed;border:2px solid #3b82f6;background:rgba(59,130,246,.12);pointer-events:none;display:none;box-sizing:border-box}
    .tag{position:fixed;font:11px/1.2 system-ui;background:#1e3a8a;color:#fff;padding:2px 5px;border-radius:3px;pointer-events:none;display:none}
    .pill{position:fixed;top:8px;right:8px;font:12px/1 system-ui;padding:5px 9px;border-radius:999px;background:#111;color:#fff;opacity:.85;pointer-events:none}
    .pill.human{background:#b45309}
    .panel{position:fixed;width:280px;background:#fff;color:#111;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:10px;font:13px system-ui;pointer-events:auto;display:none}
    .panel textarea{width:100%;height:64px;box-sizing:border-box;font:13px system-ui;margin:6px 0}
    .panel label{display:block;font-size:12px;margin-bottom:6px}
    .row{display:flex;gap:6px;justify-content:flex-end}
    button{font:12px system-ui;padding:4px 9px;border-radius:5px;border:1px solid #94a3b8;background:#f8fafc;cursor:pointer}
    button.go{background:#2563eb;color:#fff;border-color:#2563eb}
  </style>
  <div class="box" id="box"></div><div class="tag" id="tag"></div><div class="pill" id="pill"></div>
  <div class="panel" id="panel"><div id="what" style="font-size:12px;color:#475569"></div>
    <textarea id="c" placeholder="What is wrong, and what should it be?"></textarea>
    <label><input type="checkbox" id="shot" checked> Attach screenshot</label>
    <div class="row"><button id="cancel">Cancel</button><button class="go" id="add">Add to composer</button></div></div>`
  const $ = (id) => root.getElementById(id)
  const box = $('box'), tag = $('tag'), pill = $('pill'), panel = $('panel')

  const cssEscape = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, '\\$&'))
  const unique = (sel, el) => { try { const f = document.querySelectorAll(sel); return f.length === 1 && f[0] === el } catch { return false } }
  function selectorFor(el) {
    if (el.id && unique('#' + cssEscape(el.id), el)) return '#' + cssEscape(el.id)
    for (const a of ['data-testid', 'data-test', 'data-cy', 'aria-label', 'name']) {
      const v = el.getAttribute && el.getAttribute(a)
      if (v) { const s = el.tagName.toLowerCase() + '[' + a + '="' + v.replace(/"/g, '\\"') + '"]'; if (unique(s, el)) return s }
    }
    const parts = []
    let cur = el
    for (let depth = 0; cur && cur.nodeType === 1 && cur !== document.documentElement && depth < 7; depth++) {
      let part = cur.tagName.toLowerCase()
      if (cur.id) { parts.unshift('#' + cssEscape(cur.id)); break }
      const sibs = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : []
      if (sibs.length > 1) part += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')'
      parts.unshift(part)
      const s = parts.join(' > ')
      if (unique(s, el)) return s
      cur = cur.parentElement
    }
    return parts.join(' > ')
  }
  const STYLE_KEYS = ['display','position','width','height','margin','padding','color','background-color','font-size','font-weight','z-index','overflow']
  function measure(el, comment) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), styles = {}
    for (const k of STYLE_KEYS) styles[k] = cs.getPropertyValue(k)
    const attrs = {}
    for (const a of el.attributes) if (a.name !== 'class') attrs[a.name] = a.value
    return { kind: 'element', selector: selectorFor(el), tag: el.tagName, text: (el.innerText || el.textContent || ''),
      html: el.outerHTML.slice(0, 4000), classes: [...el.classList], attrs, styles,
      rect: { x: r.x, y: r.y, width: r.width, height: r.height }, pageUrl: location.href, pageTitle: document.title,
      viewport: { width: innerWidth, height: innerHeight }, comment }
  }
  const setBox = (r) => { box.style.cssText = 'display:block;left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.width + 'px;height:' + r.height + 'px' }
  const hide = () => { box.style.display = 'none'; tag.style.display = 'none' }
  const inHost = (e) => e.composedPath && e.composedPath().includes(host)
  const target = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el !== host && el !== document.documentElement && el !== document.body ? el : el }

  function onMove(e) {
    if (!active || pending || inHost(e)) return
    if (drag) {
      const x = Math.min(drag.x, e.clientX), y = Math.min(drag.y, e.clientY)
      drag.r = { x, y, width: Math.abs(e.clientX - drag.x), height: Math.abs(e.clientY - drag.y) }
      setBox(drag.r); return
    }
    hovered = target(e)
    if (!hovered) return hide()
    const r = hovered.getBoundingClientRect(); setBox(r)
    tag.textContent = hovered.tagName.toLowerCase() + (hovered.classList[0] ? '.' + hovered.classList[0] : '')
    tag.style.cssText = 'display:block;left:' + r.x + 'px;top:' + Math.max(0, r.y - 20) + 'px'
  }
  function onDown(e) { if (active && !pending && !inHost(e) && e.button === 0) { drag = { x: e.clientX, y: e.clientY, r: null }; e.preventDefault(); e.stopPropagation() } }
  function onUp(e) {
    if (!active || pending || !drag || inHost(e)) return
    const d = drag; drag = null; e.preventDefault(); e.stopPropagation()
    const moved = d.r && (d.r.width > 8 || d.r.height > 8)
    if (moved) pending = { kind: 'region', rect: d.r }
    else if (hovered) pending = { kind: 'element', el: hovered }
    else return
    const r = pending.kind === 'region' ? pending.rect : pending.el.getBoundingClientRect()
    setBox(r)
    $('what').textContent = pending.kind === 'region' ? 'Region ' + Math.round(r.width) + '×' + Math.round(r.height) + ' (screenshot required)' : tag.textContent
    const shot = $('shot'); shot.checked = true; shot.disabled = pending.kind === 'region'
    panel.style.cssText = 'display:block;left:' + Math.min(innerWidth - 300, Math.max(8, r.x)) + 'px;top:' + Math.min(innerHeight - 190, r.y + r.height + 8) + 'px'
    tag.style.display = 'none'; $('c').value = ''; $('c').focus()
  }
  const swallow = (e) => { if (active && !inHost(e)) { e.preventDefault(); e.stopPropagation() } }
  function onKey(e) { if (active && e.key === 'Escape') cancel() }
  function cancel() { pending = null; drag = null; panel.style.display = 'none'; hide(); post({ type: 'cancel' }) }
  $('cancel').onclick = cancel
  $('add').onclick = () => {
    const comment = $('c').value.trim()
    if (!comment || !pending) { $('c').focus(); return }
    const wantShot = $('shot').checked || pending.kind === 'region'
    const raw = pending.kind === 'element' ? measure(pending.el, comment)
      : { kind: 'region', rect: pending.rect, pageUrl: location.href, pageTitle: document.title, viewport: { width: innerWidth, height: innerHeight }, comment }
    // Hide our own box so the screenshot shows the page, then the host captures it.
    hide(); panel.style.display = 'none'; pending = null
    post({ type: 'annotation', raw, screenshot: wantShot })
  }
  function showStatus() {
    pill.className = 'pill' + (status === 'human' ? ' human' : '')
    pill.textContent = status === 'human' ? 'You are controlling this tab' : 'Agent is controlling this tab'
  }
  const api = {
    start() { if (active) return; active = true; document.documentElement.style.cursor = 'crosshair' },
    stop() { active = false; pending = null; drag = null; panel.style.display = 'none'; hide(); document.documentElement.style.cursor = '' },
    setStatus(s) { status = s === 'human' ? 'human' : 'agent'; showStatus() },
    isActive() { return active },
  }
  Object.defineProperty(window, '__dshAnnotator', { value: Object.freeze(api), configurable: false })
  const mount = () => { if (!host.isConnected) (document.documentElement || document).appendChild(host); showStatus() }
  addEventListener('mousemove', onMove, true); addEventListener('mousedown', onDown, true)
  addEventListener('mouseup', onUp, true); addEventListener('click', swallow, true); addEventListener('keydown', onKey, true)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount()
})()
