/** Refuse agent browser tool calls while the human drives. @module */

import type { Admission, ControlRegistry } from './control.ts'

/** Tool-name prefix the Playwright MCP provider registers under. */
export const PLAYWRIGHT_TOOL_PREFIX = 'mcp__playwright-mcp__'

/**
 * Decide whether one browser tool call may run.
 * Every browser tool is refused while the human holds the tab, reads included, since the human may be typing a secret.
 * @param control - registry for the Session's tabs.
 * @param tabId - the tab the call targets.
 * @param toolName - full tool name; anything outside the browser prefix is not this guard's business and passes.
 * @param args - tool arguments; a `url` string is checked against blocked and approved origins.
 * @param actor - main agent or delegated subagent.
 */
export function guardBrowserTool(control: ControlRegistry, tabId: string, toolName: string, args: Record<string, unknown> = {}, actor: 'agent' | 'subagent' = 'agent'): Admission {
  if (!toolName.startsWith(PLAYWRIGHT_TOOL_PREFIX)) return { ok: true }
  const url = typeof args.url === 'string' ? args.url : undefined
  return control.admit(tabId, actor, url)
}
