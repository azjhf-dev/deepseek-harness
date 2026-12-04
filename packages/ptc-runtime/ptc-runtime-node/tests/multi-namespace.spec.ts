import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { mountRuntime } from './setup.ts'

describe('multiple binding namespaces', () => {
  it('exposes two globals to one program', async () => {
    const { runtime } = await mountRuntime(new Context(), { executionMode: 'per-call', scriptPersistence: false })
    const result = await runtime.run(runtime.resolve({
      program: 'inspect(await tools.a({}), await toolbox.searchTools({ query: "x" }))',
      bindings: [
        { global: 'tools', functions: { a: () => Promise.resolve('A') } },
        { global: 'toolbox', functions: { searchTools: () => Promise.resolve([{ name: 'n', description: 'd' }]) } },
      ],
      discardCompletion: true,
    }))
    expect(result.error).toBeUndefined()
    expect(result.output.map(block => block.type === 'text' ? block.text : '').join('')).toContain('A')
  })
})
