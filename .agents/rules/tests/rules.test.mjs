import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const runner = join(here, '..', 'rules.mjs')
function fixture(files, rules) {
  const dir = mkdtempSync(join(tmpdir(), 'rules-'))
  for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), c) }
  mkdirSync(join(dir, 'r'), { recursive: true })
  writeFileSync(join(dir, 'r/rules.json'), JSON.stringify({ rules }))
  return dir
}
const run = (dir, ...a) => spawnSync('node', [runner, ...a, '--root', dir, '--rules', join(dir, 'r/rules.json')], { encoding: 'utf8' })

test('forbid-regex catches COALESCE(x, 0) and passes clean code', () => {
  const rule = { id: 'z', type: 'forbid-regex', dirs: ['src'], exts: ['.sql'], pattern: 'coalesce\\([^)]*,\\s*0\\s*\\)' }
  assert.equal(run(fixture({ 'src/a.sql': 'select COALESCE(delay, 0) from t' }, [rule]), 'check').status, 1)
  assert.equal(run(fixture({ 'src/a.sql': 'select delay from t' }, [rule]), 'check').status, 0)
})

test('hook mode exits 2 on an error rule, 0 on a warning', () => {
  const big = { 'AGENTS.md': 'x'.repeat(50) }
  const mk = (severity) => [{ id: 'b', type: 'max-bytes', file: 'AGENTS.md', limit: 10, severity }]
  assert.equal(run(fixture(big, mk('error')), 'check', '--hook').status, 2)
  assert.equal(run(fixture(big, mk('warn')), 'check', '--hook').status, 0)
})

test('glossary-avoid flags an avoided word, whole word only', () => {
  const g = '**Slip**:\nA recorded break.\n_Avoid_: incident\n'
  const rule = { id: 'g', type: 'glossary-avoid', glossary: 'GLOSSARY.md', dirs: ['docs'], exts: ['.md'] }
  assert.equal(run(fixture({ 'GLOSSARY.md': g, 'docs/a.md': 'an incident happened' }, [rule]), 'check').status, 1)
  assert.equal(run(fixture({ 'GLOSSARY.md': g, 'docs/a.md': 'incidentally fine' }, [rule]), 'check').status, 0)
})

test('two slips trigger the promote nudge', () => {
  const dir = fixture({}, [{ id: 'r1', type: 'command', run: 'true' }])
  assert.doesNotMatch(run(dir, 'slip', 'r1', 'first').stdout, /Slipped 2/)
  assert.match(run(dir, 'slip', 'r1', 'second').stdout, /Slipped 2 times/)
  assert.match(run(dir, 'promote-due').stdout, /r1/)
})
