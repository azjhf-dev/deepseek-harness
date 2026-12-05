#!/usr/bin/env node
// onto.mjs: tiny append-only ontology store with shape checks. No dependencies.
// Data: $ONTO_DIR/graph.jsonl (default ./.ontology). Optional overrides: $ONTO_DIR/shapes.json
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
const TYPES = ['artifact', 'actor', 'place', 'event', 'concept', 'hypothesis']
const BASIS = ['observed', 'reported', 'inferred']
const ANY = TYPES

// Shapes (SHACL-like, tiny). rel: allowed from/to node types plus OWL-like flags and inverse name.
const DEFAULT_SHAPES = {
  maxConf: { inferred: 0.85, same_as: 0.6 },
  // Source trust tiers (Zep/Graphiti pattern: tag sources at ingestion, derived facts inherit).
  // A claim/edge's conf can never exceed the ceiling of the tier of the artifact it cites as --src.
  trust: { primary: 1.0, secondary: 0.8, anonymous: 0.3, unclassified: 0.6 },
  rel: {
    depicts: { from: ['artifact'], to: ['place', 'actor', 'event', 'concept'], inverse: 'depicted_in' },
    listed_in: { from: ['artifact'], to: ['artifact'], inverse: 'lists' },
    preview_of: { from: ['artifact'], to: ['artifact'] },
    records: { from: ['artifact'], to: ['event', 'actor', 'place'], inverse: 'recorded_by' },
    located_in: { from: ANY, to: ['place'], transitive: true, inverse: 'contains' },
    part_of: { from: ANY, to: ANY, transitive: true, inverse: 'has_part' },
    derived_from: { from: ['artifact'], to: ['artifact'], transitive: true, inverse: 'source_of' },
    same_as: { symmetric: true, transitive: true, sameType: true },
    supports: { from: ['artifact'], to: ['hypothesis'], citeSelf: true },
    contradicts: { from: ['artifact'], to: ['hypothesis'], citeSelf: true },
  },
}
const shapes = existsSync(join(dir, 'shapes.json')) ? { ...DEFAULT_SHAPES, ...JSON.parse(readFileSync(join(dir, 'shapes.json'), 'utf8')) } : DEFAULT_SHAPES

const nodes = (g) => new Map(g.filter(r => r.k === 'node').map(r => [r.id, r]))
const trustOf = (g) => { const m = new Map(); for (const r of g) if (r.k === 'trust') m.set(r.id, r.tier); return m }
// confidence ceiling for a record, from the trust tier of the artifact it cites as src
function srcCap(r, n, trust) {
  if (r.basis === 'inferred') return undefined // inferred cap already applied separately
  const a = trust.get(r.src)
  if (a !== undefined) return shapes.trust[a] ?? shapes.trust.unclassified
  if (n.get(r.src)?.type === 'artifact') return shapes.trust.unclassified // artifact node with no tier set
  return undefined // src is a URL/path, not a tracked artifact: cannot classify
}
// validate a claim or edge record against shapes; returns list of problems
function validate(r, n, trust = new Map()) {
  const bad = []
  if (!r.src) bad.push('missing src')
  if (!BASIS.includes(r.basis)) bad.push('basis must be ' + BASIS.join('|'))
  if (!(r.conf >= 0 && r.conf <= 1)) bad.push('conf must be 0..1')
  const cap = r.k === 'edge' && shapes.maxConf[r.rel] !== undefined ? shapes.maxConf[r.rel] : undefined
  if (cap !== undefined && r.conf > cap) bad.push(`${r.rel} conf ${r.conf} above cap ${cap}`)
  if (r.basis === 'inferred' && r.conf > shapes.maxConf.inferred) bad.push(`inferred conf ${r.conf} above cap ${shapes.maxConf.inferred}`)
  const tcap = srcCap(r, n, trust)
  if (tcap !== undefined && r.conf > tcap) bad.push(`conf ${r.conf} above trust cap ${tcap} for source '${r.src}' (tier ${trust.get(r.src) ?? 'unclassified'})`)
  if (r.k === 'edge') {
    const a = n.get(r.from), b = n.get(r.to)
    if (!a || !b) bad.push('unknown node')
    else {
      const s = shapes.rel[r.rel]
      if (s) {
        if (s.from && !s.from.includes(a.type)) bad.push(`${r.rel}: from must be ${s.from.join('|')}, got ${a.type}`)
        if (s.to && !s.to.includes(b.type)) bad.push(`${r.rel}: to must be ${s.to.join('|')}, got ${b.type}`)
        if (s.sameType && a.type !== b.type) bad.push(`${r.rel}: both ends must have the same type`)
        if (r.rel === 'same_as' && r.basis !== 'inferred' && !flags.proved) bad.push('same_as must be basis inferred unless --proved SRC names a source that states identity')
        if (s.citeSelf && r.src !== r.from) bad.push(`${r.rel}: src must be the evidence artifact itself (from '${r.from}', but src is '${r.src}')`)
      }
    }
  }
  return bad
}
const add = (r, g) => {
  const bad = validate(r, nodes(g), trustOf(g))
  if (bad.length) die('REJECTED: ' + bad.join('; '))
  mkdirSync(dir, { recursive: true })
  appendFileSync(file, JSON.stringify({ ...r, at: new Date().toISOString() }) + '\n')
}
const common = () => {
  const c = flags.conf === undefined ? 0.5 : Number(flags.conf)
  return { src: flags.src, conf: c, basis: flags.basis ?? 'observed', ...flags.by ? { by: flags.by } : {} }
}

if (cmd === 'node') {
  const [id, type, ...label] = pos
  if (!id || !TYPES.includes(type)) die(`usage: node <id> <${TYPES.join('|')}> <label>`)
  const g = load()
  if (nodes(g).has(id)) die('node exists: ' + id)
  mkdirSync(dir, { recursive: true })
  appendFileSync(file, JSON.stringify({ k: 'node', id, type, label: label.join(' ') || id, ...type === 'hypothesis' ? { status: 'open' } : {}, at: new Date().toISOString() }) + '\n')
  if (flags.trust !== undefined) {
    if (type !== 'artifact') die('--trust applies to artifact nodes only')
    if (!(flags.trust in shapes.trust) || flags.trust === 'unclassified') die('trust tier must be ' + Object.keys(shapes.trust).filter(t => t !== 'unclassified').join('|'))
    appendFileSync(file, JSON.stringify({ k: 'trust', id, tier: flags.trust, at: new Date().toISOString() }) + '\n')
  }
} else if (cmd === 'trust') {
  const [id, tier] = pos
  const g = load()
  if (!id || !(tier in shapes.trust) || tier === 'unclassified') die('usage: trust <artifact-id> <' + Object.keys(shapes.trust).filter(t => t !== 'unclassified').join('|') + '>')
  if (nodes(g).get(id)?.type !== 'artifact') die('trust applies to artifact nodes only: ' + id)
  appendFileSync(file, JSON.stringify({ k: 'trust', id, tier, at: new Date().toISOString() }) + '\n')
} else if (cmd === 'claim') {
  const [node, key, ...v] = pos
  const g = load()
  if (!nodes(g).has(node) || !key || v.length === 0) die('usage: claim <node> <key> <value> --src S [--conf N] [--basis B] [--by WHO]')
  add({ k: 'claim', node, key, value: v.join(' '), ...common() }, g)
} else if (cmd === 'edge') {
  const [from, rel, to] = pos
  const g = load()
  if (!/^[a-z_]+$/.test(rel ?? '') || !nodes(g).has(from) || !nodes(g).has(to)) die('usage: edge <from> <rel_snake_case> <to> --src S [--conf N] [--basis B] [--when T] [--by WHO]')
  add({ k: 'edge', from, rel, to, ...common(), ...flags.when ? { when: flags.when } : {} }, g)
} else if (cmd === 'resolve') {
  const [id, status] = pos
  const g = load(); const n = nodes(g).get(id)
  if (!n || n.type !== 'hypothesis' || !['supported', 'refuted', 'open'].includes(status)) die('usage: resolve <hypothesis-id> <supported|refuted|open>')
  if (status !== 'open') {
    const rel = status === 'supported' ? 'supports' : 'contradicts'
    const strong = g.filter(r => r.k === 'edge' && r.to === id && r.rel === rel && r.basis !== 'inferred' && r.conf >= 0.7)
    if (strong.length === 0) die(`REJECTED: ${status} needs a ${rel} edge with basis observed or reported and conf >= 0.7`)
  }
  appendFileSync(file, JSON.stringify({ k: 'status', id, status, at: new Date().toISOString() }) + '\n')
} else if (cmd === 'check') {
  // SHACL-like audit of the whole graph
  const g = load(); const n = nodes(g); const trust = trustOf(g); let bad = 0
  for (const a of n.values()) if (a.type === 'artifact' && !trust.has(a.id)) console.log(`WARN artifact ${a.id}: no trust tier set (unclassified cap ${shapes.trust.unclassified} applies)`)
  for (const r of g.filter(r => r.k === 'claim' || r.k === 'edge')) for (const p of validate({ ...r }, n, trust)) { bad++; console.log(`VIOLATION ${r.k} ${r.node ?? r.from + '-' + r.rel + '->' + r.to}: ${p}`) }
  const st = new Map(g.filter(r => r.k === 'status').map(r => [r.id, r.status]))
  for (const h of n.values()) if (h.type === 'hypothesis' && st.get(h.id) === 'supported' && !g.some(r => r.k === 'edge' && r.to === h.id && r.rel === 'supports' && r.basis !== 'inferred' && r.conf >= 0.7)) { bad++; console.log(`VIOLATION hypothesis ${h.id}: supported without a strong observed/reported supports edge`) }
  console.log(bad ? `${bad} violation(s)` : 'ok: no shape violations')
  process.exit(bad ? 2 : 0)
} else if (cmd === 'infer') {
  // OWL-lite: inverse, symmetric, transitive closure. Printed, never stored. Basis inferred, conf = min along the chain.
  const g = load(); const E = g.filter(r => r.k === 'edge'); const seen = new Set(E.map(e => `${e.from}|${e.rel}|${e.to}`)); const out = []
  const push = (from, rel, to, conf, via) => { const k = `${from}|${rel}|${to}`; if (from !== to && !seen.has(k)) { seen.add(k); out.push({ from, rel, to, conf, via }); return true } return false }
  for (const e of E) { const s = shapes.rel[e.rel]; if (s?.inverse) push(e.to, s.inverse, e.from, e.conf, 'inverse'); if (s?.symmetric) push(e.to, e.rel, e.from, e.conf, 'symmetric') }
  for (const [rel, s] of Object.entries(shapes.rel)) if (s.transitive) {
    let grew = true
    while (grew) {
      grew = false
      const cur = [...E.filter(e => e.rel === rel), ...out.filter(e => e.rel === rel)]
      for (const a of cur) for (const b of cur) if (a.to === b.from && push(a.from, rel, b.to, Math.min(a.conf, b.conf), 'transitive')) grew = true
    }
  }
  for (const r of out) console.log(`${r.from} -${r.rel}-> ${r.to}  (inferred ${Math.round(Math.min(r.conf, 0.6) * 100) / 100}, ${r.via})`)
  if (!out.length) console.log('nothing to infer')
} else if (cmd === 'show') {
  const g = load(); const n = nodes(g).get(pos[0]); if (!n) die('no node ' + pos[0])
  const tier = trustOf(load()).get(n.id)
  console.log(`${n.id} [${n.type}${tier ? ', trust ' + tier : ''}] ${n.label}`)
  for (const r of g) {
    if (r.k === 'claim' && r.node === n.id) console.log(`  ${r.key} = ${r.value}  (${r.basis}, ${r.conf}, src ${r.src}${r.by ? ', by ' + r.by : ''})`)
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
  if (flags.format === 'jsonld') {
    // PROV-O / schema.org flavoured: nodes as typed things, edges as properties, provenance on a reified statement list
    const T = { artifact: 'prov:Entity', actor: 'prov:Agent', place: 'schema:Place', event: 'schema:Event', concept: 'skos:Concept', hypothesis: 'prov:Entity' }
    console.log(JSON.stringify({ '@context': { prov: 'http://www.w3.org/ns/prov#', schema: 'https://schema.org/', skos: 'http://www.w3.org/2004/02/skos/core#', ex: 'urn:onto:' },
      '@graph': [...nodes(g).values()].map(x => ({ '@id': 'ex:' + x.id, '@type': T[x.type], 'schema:name': x.label, ...x.type === 'hypothesis' ? { 'ex:status': st.get(x.id) ?? 'open' } : {}, ...trustOf(g).get(x.id) ? { 'ex:trustTier': trustOf(g).get(x.id) } : {} })),
      statements: g.filter(r => r.k === 'edge' || r.k === 'claim').map(r => ({ subject: 'ex:' + (r.from ?? r.node), predicate: r.rel ?? r.key, object: r.to ? 'ex:' + r.to : r.value, 'prov:hadPrimarySource': r.src, 'ex:basis': r.basis, 'ex:confidence': r.conf, ...r.by ? { 'prov:wasAttributedTo': r.by } : {} })) }, null, 2))
  } else {
    for (const x of nodes(g).values()) console.log(`- ${x.id} [${x.type}${x.type === 'hypothesis' ? ', ' + (st.get(x.id) ?? 'open') : ''}] ${x.label}`)
    for (const r of g.filter(r => r.k === 'edge')) console.log(`  ${r.from} -${r.rel}-> ${r.to} (${r.basis} ${r.conf}, ${r.src})`)
  }
} else die('commands: node claim edge trust resolve check infer show find conflicts timeline open export [--format jsonld]')
