#!/usr/bin/env node
// onto.mjs: tiny append-only ontology store. No dependencies. Data: $ONTO_DIR/graph.jsonl (default ./.ontology)
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.ONTO_DIR ?? '.ontology'
const file = join(dir, 'graph.jsonl')
const [cmd, ...rest] = process.argv.slice(2)
const flags = {}
const pos = []
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) flags[rest[i].slice(2)] = rest[++i]
  else pos.push(rest[i])
}
const die = (m) => { console.error('onto: ' + m); process.exit(1) }
const load = () => existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
const add = (r) => { mkdirSync(dir, { recursive: true }); appendFileSync(file, JSON.stringify({ ...r, at: new Date().toISOString() }) + '\n') }
const TYPES = ['artifact', 'actor', 'place', 'event', 'concept', 'hypothesis']
const BASIS = ['observed', 'reported', 'inferred']
const conf = () => { const c = flags.conf === undefined ? 0.5 : Number(flags.conf); if (!(c >= 0 && c <= 1)) die('--conf must be 0..1'); return c }
const basis = () => { const b = flags.basis ?? 'observed'; if (!BASIS.includes(b)) die('--basis must be ' + BASIS.join('|')); return b }
const need = () => { if (!flags.src) die('--src required: every claim and edge cites a source (artifact id, URL or file path)'); return flags.src }
const nodes = (g) => new Map(g.filter(r => r.k === 'node').map(r => [r.id, r]))

if (cmd === 'node') {
  const [id, type, ...label] = pos
  if (!id || !TYPES.includes(type)) die(`usage: node <id> <${TYPES.join('|')}> <label>`)
  if (nodes(load()).has(id)) die('node exists: ' + id)
  add({ k: 'node', id, type, label: label.join(' ') || id, ...type === 'hypothesis' ? { status: 'open' } : {} })
} else if (cmd === 'claim') {
  const [node, key, ...v] = pos
  if (!nodes(load()).has(node) || !key || v.length === 0) die('usage: claim <node> <key> <value> --src S [--conf N] [--basis B]')
  add({ k: 'claim', node, key, value: v.join(' '), src: need(), conf: conf(), basis: basis() })
} else if (cmd === 'edge') {
  const [from, rel, to] = pos
  const n = nodes(load())
  if (!n.has(from) || !n.has(to) || !/^[a-z_]+$/.test(rel ?? '')) die('usage: edge <from> <rel_snake_case> <to> --src S [--conf N] [--basis B] [--when T]')
  add({ k: 'edge', from, rel, to, src: need(), conf: conf(), basis: basis(), ...flags.when ? { when: flags.when } : {} })
} else if (cmd === 'resolve') {
  const [id, status] = pos
  const n = nodes(load()).get(id)
  if (!n || n.type !== 'hypothesis' || !['supported', 'refuted', 'open'].includes(status)) die('usage: resolve <hypothesis-id> <supported|refuted|open>')
  add({ k: 'status', id, status })
} else if (cmd === 'show') {
  const g = load(); const n = nodes(g).get(pos[0]); if (!n) die('no node ' + pos[0])
  console.log(`${n.id} [${n.type}] ${n.label}`)
  for (const r of g) {
    if (r.k === 'claim' && r.node === n.id) console.log(`  ${r.key} = ${r.value}  (${r.basis}, ${r.conf}, src ${r.src})`)
    if (r.k === 'edge' && r.from === n.id) console.log(`  -${r.rel}-> ${r.to}  (${r.basis}, ${r.conf}${r.when ? ', ' + r.when : ''}, src ${r.src})`)
    if (r.k === 'edge' && r.to === n.id) console.log(`  <-${r.rel}- ${r.from}  (${r.basis}, ${r.conf}, src ${r.src})`)
  }
} else if (cmd === 'find') {
  const q = (pos.join(' ')).toLowerCase(); const g = load()
  for (const n of nodes(g).values()) {
    const hay = [n.id, n.label, ...g.filter(r => r.k === 'claim' && r.node === n.id).map(r => r.value)].join(' ').toLowerCase()
    if (hay.includes(q)) console.log(`${n.id} [${n.type}] ${n.label}`)
  }
} else if (cmd === 'conflicts') {
  const g = load(); const by = new Map()
  for (const r of g.filter(r => r.k === 'claim')) { const k = r.node + '|' + r.key; by.set(k, [...by.get(k) ?? [], r]) }
  let any = false
  for (const [k, rs] of by) if (new Set(rs.map(r => r.value)).size > 1) {
    any = true; console.log('CONFLICT ' + k.replace('|', '.'))
    for (const r of rs) console.log(`  ${r.value}  (${r.basis}, ${r.conf}, src ${r.src})`)
  }
  if (!any) console.log('no conflicting claims')
} else if (cmd === 'timeline') {
  for (const r of load().filter(r => r.k === 'edge' && r.when).sort((a, b) => a.when < b.when ? -1 : 1))
    console.log(`${r.when}  ${r.from} -${r.rel}-> ${r.to}  (${r.basis}, ${r.conf}, src ${r.src})`)
} else if (cmd === 'open') {
  const g = load(); const st = new Map()
  for (const r of g.filter(r => r.k === 'status')) st.set(r.id, r.status)
  for (const n of nodes(g).values()) if (n.type === 'hypothesis' && (st.get(n.id) ?? 'open') === 'open') {
    const sup = g.filter(r => r.k === 'edge' && r.to === n.id && r.rel === 'supports').length
    const con = g.filter(r => r.k === 'edge' && r.to === n.id && r.rel === 'contradicts').length
    console.log(`${n.id}: ${n.label}  (supports ${sup}, contradicts ${con})`)
  }
} else if (cmd === 'export') {
  const g = load(); const st = new Map(g.filter(r => r.k === 'status').map(r => [r.id, r.status]))
  for (const n of nodes(g).values()) console.log(`- ${n.id} [${n.type}${n.type === 'hypothesis' ? ', ' + (st.get(n.id) ?? 'open') : ''}] ${n.label}`)
  for (const r of g.filter(r => r.k === 'edge')) console.log(`  ${r.from} -${r.rel}-> ${r.to} (${r.basis} ${r.conf}, ${r.src})`)
} else die('commands: node claim edge resolve show find conflicts timeline open export')
