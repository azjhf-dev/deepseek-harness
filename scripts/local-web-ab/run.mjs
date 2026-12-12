#!/usr/bin/env node
/**
 * A/B two local page readers on a list of ordinary public URLs: Firecrawl Local
 * (`firecrawl-local serve`, :3002) against a self-hosted Jina Reader (:3000).
 * Prints a markdown table and writes results.json beside this script.
 *
 * Usage:
 *   node scripts/local-web-ab/run.mjs [--urls scripts/local-web-ab/urls.txt] \
 *     [--firecrawl http://127.0.0.1:3002] [--jina http://127.0.0.1:3000] \
 *     [--delay-ms 1000] [--timeout-ms 60000] [--out scripts/local-web-ab/results.json]
 *
 * Politeness: requests run one at a time with a delay between them. Keep the
 * URL list to ordinary public pages that allow being read; this is not a
 * bot-protection or bypass benchmark.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = fileURLToPath(new URL('.', import.meta.url))

const { values } = parseArgs({
  options: {
    urls: { type: 'string', default: `${here}urls.txt` },
    firecrawl: { type: 'string', default: 'http://127.0.0.1:3002' },
    jina: { type: 'string', default: 'http://127.0.0.1:3000' },
    'delay-ms': { type: 'string', default: '1000' },
    'timeout-ms': { type: 'string', default: '60000' },
    out: { type: 'string', default: `${here}results.json` },
  },
})

const urls = readFileSync(values.urls, 'utf8')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line.length > 0 && !line.startsWith('#'))

const delayMs = Number(values['delay-ms'])
const timeoutMs = Number(values['timeout-ms'])

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Fetch one URL through Firecrawl Local's v2 scrape route. */
async function viaFirecrawl(base, url) {
  const started = performance.now()
  const response = await fetch(`${base}/v2/scrape`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown'] }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const parsed = await response.json()
  if (parsed.success !== true) throw new Error(parsed.error ?? 'scrape failed')
  const metadata = parsed.data?.metadata ?? {}
  return {
    ms: Math.round(performance.now() - started),
    chars: typeof parsed.data?.markdown === 'string' ? parsed.data.markdown.length : 0,
    status: typeof metadata.statusCode === 'number' ? metadata.statusCode : 200,
    note: metadata.source === 'firecrawl-cloud' ? 'cloud fallback (unexpected with FIRECRAWL_CLOUD=off)' : '',
  }
}

/** Fetch one URL through the self-hosted Jina Reader. */
async function viaJina(base, url) {
  const started = performance.now()
  const response = await fetch(`${base}/${url}`, {
    headers: { accept: 'text/plain' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await response.text()
  return {
    ms: Math.round(performance.now() - started),
    chars: text.length,
    status: response.status,
    note: '',
  }
}

const readers = [
  { name: 'firecrawl-local', run: url => viaFirecrawl(values.firecrawl, url) },
  { name: 'jina-reader', run: url => viaJina(values.jina, url) },
]

const results = []
for (const url of urls) {
  const row = { url }
  for (const reader of readers) {
    try {
      row[reader.name] = await reader.run(url)
    } catch (error) {
      row[reader.name] = { error: String(error?.message ?? error) }
    }
    await sleep(delayMs)
  }
  results.push(row)
  const f = row['firecrawl-local']
  const j = row['jina-reader']
  console.log(
    `${url}\n  firecrawl-local: ${f.error ?? `ok ${f.status} ${f.chars} chars ${f.ms}ms${f.note ? ` (${f.note})` : ''}`}\n  jina-reader:     ${j.error ?? `ok ${j.status} ${j.chars} chars ${j.ms}ms${j.note ? ` (${j.note})` : ''}`}`,
  )
}

const tally = name => ({
  ok: results.filter(r => !r[name].error && r[name].status < 400 && r[name].chars > 0).length,
  failed: results.filter(r => r[name].error || r[name].status >= 400 || r[name].chars === 0).length,
  medianMs: median(results.filter(r => !r[name].error).map(r => r[name].ms)),
})

function median(values) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const summary = Object.fromEntries(readers.map(r => [r.name, { ...tally(r.name), total: urls.length }]))
console.log('\n| reader | ok | failed | median ms |')
console.log('|---|---|---|---|')
for (const [name, t] of Object.entries(summary)) {
  console.log(`| ${name} | ${t.ok}/${t.total} | ${t.failed} | ${t.medianMs ?? '-'} |`)
}

writeFileSync(values.out, JSON.stringify({ at: new Date().toISOString(), config: values, summary, results }, null, 2))
console.log(`\nwrote ${values.out}`)
