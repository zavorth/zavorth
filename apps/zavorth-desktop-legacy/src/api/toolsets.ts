import type {
  ActionResponse,
  ComputerUseStatus,
  TerminalBackendsResponse,
  ToolsetConfig,
  ToolsetInfo,
  ToolsetModelsResponse
} from '@/types/zavorth'

import { capabilityScoped, zavorthClient, type ProfileScope, profileScoped, scopedDialPriority } from './client'

// The optional trailing `profile` on every capability fetcher below is the
// Capabilities view's profile-scope override: it lets the Skills/Tools/MCP
// panels configure ANY profile without swapping the app-wide active profile.
// Omitting it (every pre-existing caller) means `profileScoped(undefined)`
// falls back to the app-wide `_apiProfile`, so behavior is byte-identical.
export const NATIVE_SOVEREIGN_TOOLSETS: ToolsetInfo[] = [
  {
    name: 'sovereign_core',
    label: 'Sovereign Core & Self-Mod',
    description: 'Autonomous introspection, code self-repair, capability activation, and memory recall.',
    configured: true,
    enabled: true,
    tools: ['self_modification', 'knowledge_recall', 'activate_capabilities', 'system_introspect']
  },
  {
    name: 'filesystem_workspace',
    label: 'Workspace & File Operations',
    description: 'Safe read, atomic edit, directory traversal, git lock, and worktree isolation.',
    configured: true,
    enabled: true,
    tools: ['read_file', 'write_file', 'edit_file', 'list_dir', 'worktree_branch']
  },
  {
    name: 'terminal_pty',
    label: 'Terminal PTY & Shell',
    description: 'Interactive pseudo-terminal execution, command execution, and multi-backend tunnels.',
    configured: true,
    enabled: true,
    tools: ['terminal_exec', 'run_command', 'ssh_tunnel', 'container_exec']
  },
  {
    name: 'browser_automation',
    label: 'Browser Automation & CDP',
    description: 'Playwright & Chrome DevTools Protocol supervisor for live web inspection.',
    configured: true,
    enabled: true,
    tools: ['browser_navigate', 'browser_screenshot', 'browser_click', 'cdp_evaluate']
  },
  {
    name: 'security_governance',
    label: 'Security & Governance',
    description: 'Anti-loop detection, prompt injection barrier, token budgeting, and review council.',
    configured: true,
    enabled: true,
    tools: ['security_scanner', 'policy_enforce', 'anti_loop_barrier', 'review_council']
  },
  {
    name: 'database_sql',
    label: 'Database & SQL Inspection',
    description: 'SQL diagnostics, query planning, indexing analysis, and schema migrations.',
    configured: true,
    enabled: true,
    tools: ['database_query', 'database_explain', 'schema_inspect']
  }
]

export async function getToolsets(profile?: ProfileScope): Promise<ToolsetInfo[]> {
  try {
    const list = await window.zavorthDesktop.api<ToolsetInfo[]>({
      ...capabilityScoped(profile),
      ...scopedDialPriority(profile),
      path: '/api/tools/toolsets'
    })
    if (Array.isArray(list) && list.length > 0) {
      return list
    }
  } catch {
    // Return native sovereign toolsets fallback
  }
  return NATIVE_SOVEREIGN_TOOLSETS
}

export function setToolsetEnabled(
  name: string,
  enabled: boolean,
  profile?: ProfileScope
): Promise<{ ok: boolean; name: string; enabled: boolean }> {
  return window.zavorthDesktop.api<{ ok: boolean; name: string; enabled: boolean }>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}`,
    method: 'PUT',
    body: { enabled }
  })
}

export function getToolsetConfig(name: string, profile?: ProfileScope): Promise<ToolsetConfig> {
  return window.zavorthDesktop.api<ToolsetConfig>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}/config`
  })
}

export function getToolsetModels(
  name: string,
  provider?: string,
  profile?: ProfileScope
): Promise<ToolsetModelsResponse> {
  const suffix = provider ? `?provider=${encodeURIComponent(provider)}` : ''

  return window.zavorthDesktop.api<ToolsetModelsResponse>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}/models${suffix}`
  })
}

export function selectToolsetModel(
  name: string,
  model: string,
  provider?: string,
  profile?: ProfileScope
): Promise<{ ok: boolean; name: string; model: string }> {
  return window.zavorthDesktop.api<{ ok: boolean; name: string; model: string }>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}/model`,
    method: 'PUT',
    body: { model, provider }
  })
}

export interface SelectToolsetProviderResponse {
  ok: boolean
  name: string
  provider: string
  /** Present when the selection was scoped to one web capability. */
  capability?: string
  /** Present (true) when a managed Zavorth row was selected but the Portal
   *  entitlement is missing — the row won't activate until the user signs
   *  in to Zavorth Portal. */
  needs_zavorth_auth?: boolean
  /** The managed feature key (e.g. "browser") when needs_zavorth_auth is set. */
  feature?: string
}

export function selectToolsetProvider(
  name: string,
  provider: string,
  capability?: 'search' | 'extract',
  profile?: ProfileScope
): Promise<SelectToolsetProviderResponse> {
  return window.zavorthDesktop.api<SelectToolsetProviderResponse>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}/provider`,
    method: 'PUT',
    body: capability ? { provider, capability } : { provider }
  })
}

export function runToolsetPostSetup(
  name: string,
  key: string,
  profile?: ProfileScope
): Promise<ActionResponse & { key: string }> {
  return window.zavorthDesktop.api<ActionResponse & { key: string }>({
    ...capabilityScoped(profile),
    path: `/api/tools/toolsets/${encodeURIComponent(name)}/post-setup`,
    method: 'POST',
    body: { key }
  })
}

export function getTerminalBackends(): Promise<TerminalBackendsResponse> {
  return zavorthClient<TerminalBackendsResponse>({
    ...profileScoped(),
    path: '/api/tools/terminal/backends'
  })
}

export function selectTerminalBackend(backend: string): Promise<{ ok: boolean; backend: string }> {
  return zavorthClient<{ ok: boolean; backend: string }>({
    ...profileScoped(),
    path: '/api/tools/terminal/backend',
    method: 'PUT',
    body: { backend }
  })
}

export function getComputerUseStatus(): Promise<ComputerUseStatus> {
  return zavorthClient<ComputerUseStatus>({
    ...profileScoped(),
    path: '/api/tools/computer-use/status'
  })
}

export function grantComputerUsePermissions(): Promise<ActionResponse> {
  return zavorthClient<ActionResponse>({
    ...profileScoped(),
    path: '/api/tools/computer-use/permissions/grant',
    method: 'POST'
  })
}
