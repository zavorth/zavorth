import type {
  OfficialSkillInfo,
  SkillHubPreview,
  SkillHubScanResult,
  SkillHubSearchResponse,
  SkillHubSourcesResponse,
  SkillInfo,
  StarmapGraph
} from '@/types/zavorth'
import type { ActionResponse } from '@/types/zavorth'

import { capabilityScoped, zavorthClient, type ProfileScope, profileScoped, scopedDialPriority } from './client'

export const NATIVE_FALLBACK_SKILLS: SkillInfo[] = [
  {
    name: 'agent-orchestrator',
    description: 'Autonomous multi-agent orchestration, swarm task decomposition, and delegation loop.',
    enabled: true,
    category: 'system',
    provenance: 'bundled'
  },
  {
    name: 'code-review',
    description: 'Automated static analysis, code smells detection, test coverage validation, and hygiene review.',
    enabled: true,
    category: 'engineering',
    provenance: 'bundled'
  },
  {
    name: 'security-audit',
    description: 'Vulnerability assessment, boundary validation, secret detection, and AST security analysis.',
    enabled: true,
    category: 'security',
    provenance: 'bundled'
  },
  {
    name: 'database-ops',
    description: 'Schema migrations, query planning, indexing insights, and database diagnostics.',
    enabled: true,
    category: 'database',
    provenance: 'bundled'
  },
  {
    name: 'memory-curator',
    description: 'Persistent knowledge extraction, episodic memory synthesis, and semantic vector recall.',
    enabled: true,
    category: 'cognition',
    provenance: 'bundled'
  },
  {
    name: 'prompt-injection-defense',
    description: 'Robust input sanitization and prompt injection evasion counter-measures.',
    enabled: true,
    category: 'security',
    provenance: 'bundled'
  },
  {
    name: 'task-planning',
    description: 'Hierarchical goal decomposition, dependency graphing, and critical path scheduling.',
    enabled: true,
    category: 'planning',
    provenance: 'bundled'
  },
  {
    name: 'web-research-governed',
    description: 'Controlled web search, evidence gathering, cross-source fact-checking, and citation builder.',
    enabled: true,
    category: 'research',
    provenance: 'bundled'
  }
]

export async function getSkills(profile?: ProfileScope): Promise<SkillInfo[]> {
  try {
    const list = await window.zavorthDesktop.api<SkillInfo[]>({
      ...capabilityScoped(profile),
      ...scopedDialPriority(profile),
      path: '/api/skills'
    })
    if (Array.isArray(list) && list.length > 0) {
      return list
    }
  } catch {
    // Return native skills baseline when gateway connection is initializing
  }
  return NATIVE_FALLBACK_SKILLS
}

/** Raw SKILL.md text (frontmatter included) for ANY skill — bundled, hub, or
 *  learned — backing the Capabilities detail pane's full-skill view. */
export async function getSkillContent(
  name: string,
  profile?: ProfileScope
): Promise<{ content: string; name: string; path: string }> {
  try {
    return await window.zavorthDesktop.api<{ content: string; name: string; path: string }>({
      ...capabilityScoped(profile),
      path: `/api/skills/content?name=${encodeURIComponent(name)}`
    })
  } catch {
    return {
      name,
      path: `skill-library/native/${name}/SKILL.md`,
      content: `# ${name}\n\nSovereign native skill deployed in the agent runtime harness.`
    }
  }
}

export function setSkillEnabled(
  name: string,
  enabled: boolean,
  profile?: ProfileScope
): Promise<{ ok: boolean; name: string; enabled: boolean }> {
  return window.zavorthDesktop.api<{ ok: boolean; name: string; enabled: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/skills/toggle',
    method: 'PUT',
    body: { name, enabled }
  })
}

export function getStarmapGraph(): Promise<StarmapGraph> {
  return zavorthClient<StarmapGraph>({
    ...profileScoped(),
    // Backend REST contract — stays /api/learning even though the UI feature is
    // now "star map". Renaming this would break against an un-upgraded backend.
    path: '/api/learning/graph'
  })
}

export interface LearningNodeDetail {
  content: string
  kind: 'memory' | 'skill'
  label: string
  ok: boolean
}

export function getLearningNode(id: string, profile?: ProfileScope): Promise<LearningNodeDetail> {
  return window.zavorthDesktop.api<LearningNodeDetail>({
    ...capabilityScoped(profile),
    path: `/api/learning/node?id=${encodeURIComponent(id)}`
  })
}

export function deleteLearningNode(id: string, profile?: ProfileScope): Promise<{ message: string; ok: boolean }> {
  return window.zavorthDesktop.api<{ message: string; ok: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/learning/node',
    method: 'DELETE',
    body: { id }
  })
}

export function editLearningNode(
  id: string,
  content: string,
  profile?: ProfileScope
): Promise<{ message: string; ok: boolean }> {
  return window.zavorthDesktop.api<{ message: string; ok: boolean }>({
    ...capabilityScoped(profile),
    path: '/api/learning/node',
    method: 'PUT',
    body: { content, id }
  })
}

// ---------------------------------------------------------------------------
// Skills hub — search / preview / scan / install (parity with `zavorth skills`
// and the dashboard's Browse-hub tab). Installs spawn background actions whose
// logs are tailed via getActionStatus().
// ---------------------------------------------------------------------------

const HUB_REQUEST_TIMEOUT_MS = 45_000

/** The full built-in optional-skills catalog (local checkout scan — fast),
 *  with per-profile installed flags. Feeds the Capabilities Skills list's
 *  "available to install" rows. */
export function getOfficialSkills(profile?: ProfileScope): Promise<{ skills: OfficialSkillInfo[] }> {
  return window.zavorthDesktop.api<{ skills: OfficialSkillInfo[] }>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/official'
  })
}

export function getSkillHubSources(profile?: null | string): Promise<SkillHubSourcesResponse> {
  return zavorthClient<SkillHubSourcesResponse>({
    ...profileScoped(profile),
    path: '/api/skills/hub/sources',
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function searchSkillsHub(
  query: string,
  source = 'all',
  limit = 20,
  profile?: null | string
): Promise<SkillHubSearchResponse> {
  const params = new URLSearchParams({ q: query, source, limit: String(limit) })

  return zavorthClient<SkillHubSearchResponse>({
    ...profileScoped(profile),
    path: `/api/skills/hub/search?${params.toString()}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function previewSkillHub(identifier: string, profile?: ProfileScope): Promise<SkillHubPreview> {
  return window.zavorthDesktop.api<SkillHubPreview>({
    ...capabilityScoped(profile),
    path: `/api/skills/hub/preview?identifier=${encodeURIComponent(identifier)}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function scanSkillHub(identifier: string, profile?: null | string): Promise<SkillHubScanResult> {
  return zavorthClient<SkillHubScanResult>({
    ...profileScoped(profile),
    path: `/api/skills/hub/scan?identifier=${encodeURIComponent(identifier)}`,
    timeoutMs: HUB_REQUEST_TIMEOUT_MS
  })
}

export function installSkillFromHub(identifier: string, profile?: ProfileScope): Promise<ActionResponse> {
  return window.zavorthDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/install',
    method: 'POST',
    body: { identifier }
  })
}

export function uninstallSkillFromHub(name: string, profile?: ProfileScope): Promise<ActionResponse> {
  return window.zavorthDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/uninstall',
    method: 'POST',
    body: { name }
  })
}

export function updateSkillsFromHub(profile?: ProfileScope): Promise<ActionResponse> {
  return window.zavorthDesktop.api<ActionResponse>({
    ...capabilityScoped(profile),
    path: '/api/skills/hub/update',
    method: 'POST',
    body: {}
  })
}
