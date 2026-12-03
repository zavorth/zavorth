/**
 * Codex Desktop View Types
 */

import type {
  CodexChatCitation,
  CodexChatMessage,
  CodexLanguage,
  CodexModelOption,
  CodexRouteMode,
  CodexScopeMode,
  CodexSourceItem,
  CodexStudioArtifactItem,
  CodexTone,
  CodexWorkspaceItem,
} from '@/store/codex';

export type {
  CodexChatCitation,
  CodexChatMessage,
  CodexLanguage,
  CodexModelOption,
  CodexRouteMode,
  CodexScopeMode,
  CodexSourceItem,
  CodexSourceItem as CodexSourceDocument,
  CodexStudioArtifactItem,
  CodexStudioArtifactItem as CodexStudioArtifact,
  CodexTone,
  CodexWorkspaceItem,
};

export interface CodexViewProps {
  readonly initialCodexId?: string;
  readonly onNavigateBack?: () => void;
}

export type CodexIntentPreset = 'organize' | 'study' | 'research' | 'audio' | 'strategy';

export interface CodexIntentCard {
  readonly id: CodexIntentPreset;
  readonly iconName: string;
  readonly title: string;
  readonly description: string;
  readonly defaultScope: CodexScopeMode;
  readonly suggestedTags: readonly string[];
}
