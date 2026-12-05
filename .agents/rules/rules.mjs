#!/usr/bin/env node
// rules.mjs: turn "don't do that" prompt reminders into checks. Zero dependencies.
// Usage: node .agents/rules/rules.mjs <check|list|slip|promote-due> [id] [--hook] [--root DIR] [--rules FILE]
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, extname, dirname, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d }
const cmd = args[0] ?? 'check'
const root = resolve(opt('--root', process.cwd()))
const rulesFile = resolve(opt('--rules', join(here, 'rules.json')))
const slipsFile = join(dirname(rulesFile), 'slips.json')
const hook = flag('--hook')
const SKIP = new Set(['node_modules', '.git', 'vendor', 'dist', 'build', '.ontology', 'snapshots'])

const config = JSON.parse(readFileSync(rulesFile, 'utf8'))
const slips = existsSync(slipsFile) ? JSON.parse(readFileSync(slipsFile, 'utf8')) : {}

function* walk(dir, exts) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue
    const p = join(dir, name)
    const s = statSync(p)
    if (s.isDirectory()) yield* walk(p, exts)
    else if (!exts || exts.includes(extname(name))) yield p
  }
}
function files(rule) {
  const out = []
  for (const d of rule.dirs ?? ['.']) {
    const base = join(root, d)
    if (existsSync(base)) out.push(...walk(base, rule.exts))
  }
  return out.filter((f) => !(rule.exclude ?? []).some((e) => relative(root, f).startsWith(e)))
}

// A check returns an array of finding strings (empty = pass).
const checks = {
  'forbid-regex'(rule) {
    const re = new RegExp(rule.pattern, 'i')
    const found = []
    for (const f of files(rule)) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (re.test(line)) found.push(`${relative(root, f)}:${i + 1}: ${line.trim().slice(0, 120)}`)
      })
    }
    return found
  },
  'max-bytes'(rule) {
    const f = join(root, rule.file)
    if (!existsSync(f)) return []
    const n = statSync(f).size
    return n > rule.limit ? [`${rule.file} is ${n} bytes, budget ${rule.limit}`] : []
  },
  'glossary-avoid'(rule) {
    const g = join(root, rule.glossary)
    if (!existsSync(g)) return [`${rule.glossary} missing`]
    // Entry shape: **Term**: definition, then optional "_Avoid_: a, b (note)" line.
    const avoid = []
    let term = null
    for (const line of readFileSync(g, 'utf8').split('\n')) {
      const t = line.match(/^\*\*(.+?)\*\*:/)
      if (t) term = t[1]
      const a = line.match(/^_Avoid_:\s*(.+)$/)
      if (a && term) for (const w of a[1].replace(/\(.*?\)/g, '').split(',')) if (w.trim()) avoid.push([w.trim(), term])
    }
    const found = []
    for (const f of files(rule)) {
      if (relative(root, f) === rule.glossary) continue
      const text = readFileSync(f, 'utf8')
      for (const [w, term2] of avoid) {
        const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (new RegExp(`\\b${esc}\\b`, 'i').test(text)) found.push(`${relative(root, f)}: uses "${w}", glossary term is "${term2}"`)
      }
    }
    return found
  },
  'ontology-check'(rule) {
    const graph = join(root, rule.graph ?? '.ontology/graph.jsonl')
    if (!existsSync(graph)) return []
    const r = spawnSync('node', [join(root, '.agents/skills/ontology/scripts/onto.mjs'), 'check'], { cwd: root, encoding: 'utf8' })
    return r.status === 0 ? [] : (r.stdout + r.stderr).trim().split('\n').slice(0, 10)
  },
  command(rule) {
    const r = spawnSync(rule.run, { shell: true, cwd: root, encoding: 'utf8' })
    return r.status === 0 ? [] : [(r.stdout + r.stderr).trim().split('\n').slice(0, 5).join(' | ')]
  },
}

function runChecks(only) {
  let errors = 0, warns = 0
  for (const rule of config.rules) {
    if (only && rule.id !== only) continue
    const fn = checks[rule.type]
    if (!fn) { console.error(`rule ${rule.id}: unknown type ${rule.type}`); errors++; continue }
    const found = fn(rule)
    const sev = rule.severity ?? 'error'
    if (!found.length) { console.log(`PASS  ${rule.id}`); continue }
    console.log(`${sev === 'error' ? 'FAIL' : 'WARN'}  ${rule.id}: ${rule.message ?? ''}`)
    for (const f of found.slice(0, 8)) console.log(`        ${f}`)
    if (found.length > 8) console.log(`        ... ${found.length - 8} more`)
    sev === 'error' ? errors++ : warns++
  }
  return { errors, warns }
}

if (cmd === 'check') {
  const { errors, warns } = runChecks(args[1] && !args[1].startsWith('--') ? args[1] : undefined)
  console.log(`${errors} error(s), ${warns} warning(s)`)
  if (errors) { if (hook) console.error('rules-as-tests: blocked, fix the failing rule(s) above'); process.exit(hook ? 2 : 1) }
} else if (cmd === 'list') {
  for (const r of config.rules) console.log(`${r.id}\t${r.type}\t${r.severity ?? 'error'}\tslips=${slips[r.id]?.count ?? 0}`)
} else if (cmd === 'slip') {
  // Record that a model broke an invariant. At two slips the reminder should become a check.
  const id = args[1]
  if (!id || !config.rules.some((r) => r.id === id)) { console.error('slip: give a rule id from `list`; to add a new rule, edit rules.json'); process.exit(1) }
  const note = args.slice(2).filter((a) => !a.startsWith('--')).join(' ')
  const e = slips[id] ?? { count: 0, notes: [] }
  e.count++; if (note) e.notes.push(note)
  slips[id] = e
  writeFileSync(slipsFile, JSON.stringify(slips, null, 2) + '\n')
  console.log(`${id}: ${e.count} slip(s)`)
  if (e.count >= 2) console.log(`Slipped ${e.count} times. Delete the prompt reminder for this rule and keep the check (see SKILL.md, "Two strikes").`)
} else if (cmd === 'promote-due') {
  const due = Object.entries(slips).filter(([, v]) => v.count >= 2)
  due.forEach(([id, v]) => console.log(`${id}\t${v.count} slips`))
  if (!due.length) console.log('none')
} else {
  console.error('usage: rules.mjs <check [id]|list|slip <id> [note]|promote-due> [--hook] [--root DIR] [--rules FILE]')
  process.exit(1)
}
