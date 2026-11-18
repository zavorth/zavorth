import { CONTRACTS } from '../registry.js';
import type {
  SurfaceRenderedResponse,
  SurfaceRenderTarget,
  SurfaceResponse,
} from '../surface/SurfaceResponseContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const CHANNEL_CAPABILITY_CONTRACT_VERSION = CONTRACTS.CHANNEL_CAPABILITY;

// Open channel registry: known ids stay for autocomplete/documentation, any
// descriptor-registered channel id is accepted (runtime validates against the
// builtin descriptors). Adding a channel must not require editing this union.
export type ChannelCapabilityChannel =
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'signal'
  | 'imessage'
  | 'cli'
  | 'web'
  | 'slack'
  | 'instagram'
  | 'teams'
  | 'email'
  | string;

export type ChannelCapabilityNativeMode =
  | 'inline_keyboard'
  | 'action_row_components'
  | 'structured_text_fallback'
  | 'dense_cli'
  | 'web_api_payload';

export type ChannelCapabilitySupport = {
  buttons: boolean;
  menus: boolean;
  pagetion: boolean;
  tables: boolean;
  lists: boolean;
  safeMarkdown: boolean;
  attachments: boolean;
  qrLogin: boolean;
  threadBinding: boolean;
  fallbackText: boolean;
  reactions?: boolean;
  voiceReply?: boolean;
};

export type ChannelCapabilityLimits = {
  maxTextLength: number;
  maxActionsPerRow: number;
  maxButtons: number;
};

export type SensoryModality =
  | 'streaming_text'
  | 'voice_duplex'
  | 'interactive_cards'
  | 'headless_signals'
  | 'file_transfer'
  | 'rich_canvas';

export type SensoryMeshCapability = {
  readonly supportedModalities: readonly SensoryModality[];
  readonly streamingEnabled: boolean;
  readonly duplexAudioCapable: boolean;
  readonly canvasRenderingCapable: boolean;
  readonly binaryPayloadLimitBytes?: number;
};

export type ChannelCapabilityProfile = {
  channel: ChannelCapabilityChannel;
  label: string;
  renderTarget: SurfaceRenderTarget;
  required: boolean;
  nativeMode: ChannelCapabilityNativeMode;
  support: ChannelCapabilitySupport;
  limits: ChannelCapabilityLimits;
  fallbackStrategy: string;
  commandSurface: string[];
  /** Required: every profile carries the channel's sensory mesh (from descriptor data). */
  sensoryMesh: SensoryMeshCapability;
  safety: {
    mentionsSafe: boolean;
    mutatingActionsRequireApproval: boolean;
    untrustedContentDelimited: boolean;
    rawSecretsSerialized: false;
  };
};

export type ChannelCapabilityAdaptedResponse = {
  channel: ChannelCapabilityChannel;
  renderTarget: SurfaceRenderTarget;
  nativeMode: ChannelCapabilityNativeMode;
  responseId: string;
  intent: SurfaceResponse['intent'];
  rendered: SurfaceRenderedResponse;
  capabilityUsed: {
    nativeButtons: boolean;
    nativeMenus: boolean;
    fallbackText: boolean;
    denseTable: boolean;
    webPayload: boolean;
  };
  status: 'native' | 'fallback' | 'projection' | 'blocked';
  summary: string;
};

export type ChannelCapabilityCheck = {
  id: string;
  channel: ChannelCapabilityChannel | 'all';
  status: 'pass' | 'warn' | 'fail';
  kind:
    | 'profile-defined'
    | 'surface-rendered'
    | 'native-buttons'
    | 'fallback-text'
    | 'dense-cli'
    | 'web-payload'
    | 'same-response-contract'
    | 'safety'
    | 'evidence-drift';
  summary: string;
  recommendation: string | null;
};

export type ChannelCapabilitySnapshot = {
  generatedAt: string;
  contractVersion: typeof CHANNEL_CAPABILITY_CONTRACT_VERSION;
  source: 'ZavorthChannelCapabilityAwarenessService';
  gate: 'channel-capability-awareness';
  phase: 'checkpoint-7-channel-capability-awareness';
  status: 'ready' | 'attention' | 'blocked';
  profiles: ChannelCapabilityProfile[];
  adaptedExamples: ChannelCapabilityAdaptedResponse[];
  checks: ChannelCapabilityCheck[];
  summary: {
    profiles: number;
    requiredProfiles: number;
    nativeChannels: number;
    fallbackChannels: number;
    passedChecks: number;
    warningChecks: number;
    failedChecks: number;
    isPrivilegedSurface: false;
    allRequiredChannelsCovered: boolean;
  };
  safety: {
    sharedResponseContract: true;
    noTelegramPrivileging: true;
    channelSpecificRenderingOnly: true;
    noZavorthControlVisualMutation: true;
    rawSecretsSerialized: false;
  };
  commands: {
    report: 'npx tsx scripts/zavorth-channel-capability-awareness.ts';
    json: 'npx tsx scripts/zavorth-channel-capability-awareness.ts --json';
    selected: 'npx tsx scripts/zavorth-channel-capability-awareness.ts --json --channel=<channel>';
    check: 'node scripts/zavorth-channel-capability-awareness-check.mjs';
  };
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
};
