import { describe, expect, it } from 'vitest'
import { renderToolDeclaration, searchToolSchemas } from '@deepseek-ai/dsh-tool-registry-ptc/src/ts-types.ts'
import type { ToolSdkSchema } from '@deepseek-ai/dsh-tool-registry-ptc/src/ts-types.ts'

const make = (name: string, description: string): ToolSdkSchema => ({
  name, description,
  parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  output: { type: 'string' },
} as unknown as ToolSdkSchema)

describe('searchToolSchemas', () => {
  const schemas = [make('read_file', 'Read a file from disk'), make('web_fetch', 'Fetch a web page'), make('bash', 'Run a shell command')]

  it('ranks name matches first', () => {
    expect(searchToolSchemas(schemas, 'file')[0]?.name).toBe('read_file')
    expect(searchToolSchemas(schemas, 'fetch web page')[0]?.name).toBe('web_fetch')
  })
  it('returns nothing for no match and honors limit', () => {
    expect(searchToolSchemas(schemas, 'zzz')).toEqual([])
    expect(searchToolSchemas(schemas, 'a', 1)).toHaveLength(1)
  })
  it('describes a tool declaration', () => {
    expect(renderToolDeclaration(schemas[0]!)).toContain('read_file: {')
  })
})
