/**
 * Canonical, platform-agnostic channel capability contract.
 *
 * A channel is identified EXCLUSIVELY by what it can do — never by its name.
 * Renderers and senders must branch on these capability flags alone; any
 * channel that declares a capability automatically inherits the behaviour
 * gated behind it (ZERO BUILTINS, ZERO IF-BY-STRING).
 *
 * The contract is fail-closed: consumers that receive a capability object
 * with absent fields fall back to {@link DEFAULT_CHANNEL_CAPABILITIES} so a
 * partially-declared channel degrades to plain numbered-text output instead
 * of crashing.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import type {
  ChannelCapabilityProfile,
} from '../../../../contracts/channel/ChannelCapabilityContract.js';

export const CHANNEL_CAPABILITIES_CONTRACT_VERSION = CONTRACTS.CHANNEL_CAPABILITIES;

export interface ChannelCapabilities {
  /** Inline button rows (e.g. interactive action buttons attached to a message). */
  readonly supportsInlineButtons: boolean;
  /** Persistent custom keyboards / menus replacing free-text input. */
  readonly supportsCustomKeyboards: boolean;
  /** Rich markdown formatting is rendered natively (bold, code, lists). */
  readonly supportsRichMarkdown: boolean;
  /** Topics / threads / forum posts with reply binding. */
  readonly supportsThreading: boolean;
  /** Progressive streaming responses with in-place edit. */
  readonly supportsStreaming: boolean;
  /** Voice notes are transcribed to text (speech-to-text input). */
  readonly supportsAudioVoiceInput: boolean;
  /** Text can be rendered as a voice note (text-to-speech output). */
  readonly supportsAudioVoiceOutput: boolean;
  /** Emoji reactions can be applied to messages. */
  readonly supportsReactions: boolean;
  /** Short-lived messages that disappear automatically. */
  readonly supportsEphemeralMessages: boolean;
  /** Hard transport ceiling for a single outbound text payload. */
  readonly maxMessageLength: number;
}

/**
 * Fail-closed default capability set: a channel that declares nothing gets
 * conservative plain-text behaviour. Every flag is false and the message
 * length matches the lowest common denominator across known transports.
 */
export const DEFAULT_CHANNEL_CAPABILITIES: Readonly<ChannelCapabilities> = Object.freeze({
  supportsInlineButtons: false,
  supportsCustomKeyboards: false,
  supportsRichMarkdown: false,
  supportsThreading: false,
  supportsStreaming: false,
  supportsAudioVoiceInput: false,
  supportsAudioVoiceOutput: false,
  supportsReactions: false,
  supportsEphemeralMessages: false,
  maxMessageLength: 2000,
});

/**
 * Lift a legacy {@link ChannelCapabilityProfile} into the universal contract.
 * Descriptor data remains the single source of truth; this adapter projects
 * the legacy support flags, limits and sensory mesh onto the canonical shape
 * so renderers can migrate to capability checks without every channel
 * descriptor being rewritten in the same commit.
 */
export function capabilitiesFromProfile(profile: ChannelCapabilityProfile): Readonly<ChannelCapabilities> {
  const support = profile.support;
  const limits = profile.limits;
  const mesh = profile.sensoryMesh;
  return Object.freeze({
    supportsInlineButtons: support.buttons === true,
    supportsCustomKeyboards: support.menus === true,
    supportsRichMarkdown: support.safeMarkdown === true,
    supportsThreading: support.threadBinding === true,
    supportsStreaming: mesh.streamingEnabled === true || mesh.supportedModalities.includes('streaming_text') === true,
    supportsAudioVoiceInput: mesh.duplexAudioCapable === true || mesh.supportedModalities.includes('voice_duplex') === true,
    supportsAudioVoiceOutput: support.voiceReply === true,
    supportsReactions: support.reactions === true,
    supportsEphemeralMessages: false,
    maxMessageLength: typeof limits.maxTextLength === 'number' && limits.maxTextLength > 0
      ? limits.maxTextLength
      : DEFAULT_CHANNEL_CAPABILITIES.maxMessageLength,
  });
}
