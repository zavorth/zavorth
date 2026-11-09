import type { AgentsAvatarGenerateResult } from "../../../../../packages/gateway-protocol/src/index.js";
import type { ApplicationConfigCapability } from "../../../app/config.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";

export type GeneratedAvatar = AgentsAvatarGenerateResult;

export type AvatarDataUrlResult =
  | { ok: true; dataUrl: string }
  | { ok: false; reason: "unusable" | "too-detailed" };

export type AgentIdentityDraft = {
  name: string | null;
  emoji: string | null;
  avatar: string | null;
};

export type AgentIdentityOutcome = { error: string } | null;

export type AgentIdentityEditorHost = {
  identityDraft: AgentIdentityDraft;
  identitySaving: boolean;
  identityOutcome: Promise<AgentIdentityOutcome> | null;
};

export type AvatarPickerMode = "bot" | "generate" | "upload";

export type AvatarPickerCandidate = {
  name: string;
  description: string;
  dataUrl: string;
};

export type AvatarPickerFooterState = {
  mode: AvatarPickerMode;
  canGenerate: boolean;
  generated: boolean;
  busy: boolean;
};

export type AvatarPickerActions = {
  generate: () => Promise<void>;
  reset: () => void;
  footerState: () => AvatarPickerFooterState;
};

export type AvatarPickerProps = {
  agentId: string;
  avatar: string | null;
  disabled: boolean;
  onSelect: (dataUrl: string) => void;
  onUpload: (file: File) => void;
  onGenerate: (prompt: string) => Promise<GeneratedAvatar>;
  footerGeneration?: boolean;
  onActionsReady?: (actions: AvatarPickerActions | null) => void;
  onReset?: () => void;
};

export type SaveIdentityDraftParameters = {
  host: AgentIdentityEditorHost;
  config?: ApplicationConfigCapability;
  expectedClient: GatewayBrowserClient;
  agentId: string;
  agents: ApplicationContext["agents"];
  agentIdentity: ApplicationContext["agentIdentity"];
  runtimeConfig: ApplicationContext["runtimeConfig"];
  canDispatch: () => boolean;
  isCurrent: () => boolean;
  onSaved: () => void;
  onRetry: () => Promise<unknown>;
};
