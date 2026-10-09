import type { UniversalReplyPortKind } from '../../../../runtime/agent/UniversalAgentRuntimeTypes.js';
import { UNIVERSAL_AGENT_CHANNELS } from '../../../../runtime/agent/UniversalAgentRuntimeTypes.js';

export type ChannelReplyCapabilities = {
  kind: UniversalReplyPortKind;
  maxTextLength: number;
  supportsChunks: boolean;
  supportsEdit: boolean;
  supportsArtifacts: boolean;
  supportsTyping: boolean;
};

const BASELINE_CAPABILITIES: Omit<ChannelReplyCapabilities, 'kind'> = {
  maxTextLength: 4_000,
  supportsChunks: true,
  supportsEdit: false,
  supportsArtifacts: true,
  supportsTyping: false,
};

// Per-channel overrides beyond the baseline. Channels not listed here inherit
// BASELINE_CAPABILITIES, so a newly registered channel gets sane reply limits
// without editing this matrix.
const CHANNEL_CAPABILITY_OVERRIDES: Partial<Record<UniversalReplyPortKind, Omit<ChannelReplyCapabilities, 'kind'>>> = {
  web: {
    maxTextLength: 16_000,
    supportsChunks: true,
    supportsEdit: true,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  cli: {
    maxTextLength: 32_000,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: true,
    supportsTyping: false,
  },
  telegram: {
    maxTextLength: 4_096,
    supportsChunks: true,
    supportsEdit: true,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  discord: {
    maxTextLength: 2_000,
    supportsChunks: true,
    supportsEdit: true,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  api: {
    maxTextLength: 32_000,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: true,
    supportsTyping: false,
  },
  whatsapp: {
    maxTextLength: 4_096,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  slack: {
    maxTextLength: 4_000,
    supportsChunks: true,
    supportsEdit: true,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  signal: {
    maxTextLength: 2_000,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: true,
    supportsTyping: false,
  },
  teams: {
    maxTextLength: 4_000,
    supportsChunks: true,
    supportsEdit: true,
    supportsArtifacts: true,
    supportsTyping: true,
  },
  email: {
    maxTextLength: 32_000,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: true,
    supportsTyping: false,
  },
  unknown: {
    maxTextLength: 4_000,
    supportsChunks: true,
    supportsEdit: false,
    supportsArtifacts: false,
    supportsTyping: false,
  },
};

const DEFAULT_CAPABILITIES = Object.fromEntries(
  UNIVERSAL_AGENT_CHANNELS.map((kind) => [
    kind,
    { kind, ...BASELINE_CAPABILITIES, ...(CHANNEL_CAPABILITY_OVERRIDES[kind] ?? {}) },
  ]),
) as Record<UniversalReplyPortKind, ChannelReplyCapabilities>;

export class ChannelCapabilityMatrix {
  private readonly capabilities: Record<UniversalReplyPortKind, ChannelReplyCapabilities>;

  constructor(overrides: Partial<Record<UniversalReplyPortKind, Partial<ChannelReplyCapabilities>>> = {}) {
    this.capabilities = Object.fromEntries(
      Object.entries(DEFAULT_CAPABILITIES).map(([kind, capabilities]) => [
        kind,
        {
          ...capabilities,
          ...(overrides[kind as UniversalReplyPortKind] || {}),
          kind: kind as UniversalReplyPortKind,
          maxTextLength: Math.max(1, overrides[kind as UniversalReplyPortKind]?.maxTextLength || capabilities.maxTextLength),
        },
      ]),
    ) as Record<UniversalReplyPortKind, ChannelReplyCapabilities>;
  }

  public get(kind: UniversalReplyPortKind): ChannelReplyCapabilities {
    return this.capabilities[kind] || this.capabilities.unknown;
  }
}
