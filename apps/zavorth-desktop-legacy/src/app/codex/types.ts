/**
 * Codex Desktop View Types
 */

import type {
  CodexScopeMode,
  CodexSourceItem,
  CodexStudioArtifactItem,
  CodexWorkspaceItem,
} from '@/store/codex'

export interface CodexViewProps {
  readonly initialCodexId?: string
}

export type CodexIntentPreset = 'organize' | 'study' | 'research'

export interface CodexIntentCard {
  readonly id: CodexIntentPreset
  readonly iconName: string
  readonly title: string
  readonly description: string
  readonly defaultScope: CodexScopeMode
  readonly suggestedTags: readonly string[]
}
