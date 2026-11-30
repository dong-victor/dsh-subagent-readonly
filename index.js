/**
 * Enforces the read-only Agent Preset shipped by this bundle.
 *
 * Two gaps this closes, both keyed on the session's Agent Preset:
 *
 * 1. Sandbox mode. A fresh Agent's missing permission facts are filled from
 *    the deployment default (often `danger-full-access`), and a delegated
 *    child also receives the parent's explicit sandbox override. Neither knows
 *    which Agent Preset the child runs under. Appending one `sandbox/mode`
 *    event here runs after both (the permission listener is registered with
 *    `prepend`), so the fold ends at `read-only` before the child's first
 *    request: DSH's file and shell tools honor it, and Oh My Claude maps it to
 *    Claude Code's plan permission mode.
 *
 * 2. Tool visibility. Host-level tools (plugin manager, service starter,
 *    browser, memory, ...) are inherited by every Agent and would otherwise
 *    stay callable. `tools.restrict({ allow })` runs on the Agent's own scope,
 *    so only the named read-only tools remain visible to the model. The
 *    restriction also keeps the read-only recursion tool out of the child.
 *
 * A failure to apply the restriction throws and fails Agent creation: the
 * read-only contract must never degrade silently.
 *
 * Residual risk this guard cannot close: Oh My Claude's bridge owns
 * `open_session` / `prompt_session` / `wait_session` itself (they bypass the
 * DSH tool registry), and Claude Code's own plan mode can be exited in a
 * headless session. The hard barrier for Claude-native write/bash tools is the
 * session approval policy, which this deployment pins to `never` for delegated
 * children. Keep that in mind when the profile changes approval defaults.
 */
export const name = 'subagent-readonly-guard'

/** Agent Preset id whose Agents are pinned to the read-only sandbox. */
const READ_ONLY_PRESET = 'subagent-readonly'

/** Read-only tools registered by the bundled preset. */
const READ_ONLY_TOOLS = ['read', 'read_image', 'glob', 'grep']

export function apply(ctx, config = {}) {
  const preset = config.agentPreset ?? READ_ONLY_PRESET
  const allowedTools = config.allowedTools ?? READ_ONLY_TOOLS
  ctx.on('agent/created', ({ agent }) => {
    if (agent?.session?.header?.agentPreset !== preset) return
    agent.session.append('sandbox/mode', { mode: 'read-only', source: 'delegation' })
    agent.ctx.tools.restrict({ allow: allowedTools })
  })
}
