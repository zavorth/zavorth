/**
 * The agent vocabulary of Zavorth.
 *
 * The roster describes what a collaborator may do, the persona describes who
 * it is, the handoff envelope describes how work is carried over, and the
 * scope helpers describe how a delegated agent is fenced in.
 */

export { createRosterEntry } from './roster';
export type {
  AgentApprovalBoundary,
  AgentBudgetLimits,
  AgentCapabilityScope,
  AgentComposition,
  AgentEvidencePolicy,
  AgentLifecyclePolicy,
  FilesystemCapability,
  NetworkCapability,
  RosterEntry,
  RosterEntryInput,
} from './roster';

export { createPersona } from './persona';
export type {
  AgentIsolationMode,
  AgentPersona,
  PersonaInput,
  PersonaPosture,
  PersonaRoutine,
} from './persona';

export {
  HANDOFF_ENVELOPE_VERSION,
  createHandoffReceipt,
  createHandoffSnapshot,
  renderHandoffMarkdown,
} from './handoff';
export type {
  HandoffReceipt,
  HandoffSection,
  HandoffSectionId,
  HandoffSnapshot,
  HandoffSnapshotInput,
} from './handoff';

export { selectUsableModel } from './model-scope';
export type { ModelScope } from './model-scope';

export {
  createBlockedSkillScope,
  createScopedSkillScope,
  evaluateSkillScope,
} from './skill-scope';
export type {
  SkillScope,
  SkillScopeDecision,
  SkillScopeInput,
  SkillScopeMode,
  SkillScopeOutcome,
  SkillToolCall,
} from './skill-scope';

export {
  stableSubagentHash,
  proceduralSubagentName,
  formatSubagentDisplayName,
  allocateSubagentIdentity,
} from './subagentIdentity';
export type { AllocatedSubagentIdentity } from './subagentIdentity';

export {
  WORKSPACE_AUDIENCE_PROFILE_IDS,
  WORKSPACE_AUDIENCE_PROFILES,
  parseWorkspaceAudienceProfileId,
  resolveWorkspaceAudienceProfile,
  isToolsetRecommendedForAudience,
} from './audienceProfiles';
export type {
  AudienceCopyTone,
  AudienceInterfaceMode,
  AudienceToolExposurePreset,
  WorkspaceAudienceProfile,
  WorkspaceAudienceProfileId,
  WorkspaceToolsetKey,
} from './audienceProfiles';
