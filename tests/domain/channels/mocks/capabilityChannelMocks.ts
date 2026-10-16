/**
 * Polymorphic capability-driven channel mocks (Fase 4 - zero-fragility tests).
 *
 * Test suites assert WHAT A CHANNEL CAN DO, never which external platform it
 * is. These helpers fabricate channels purely from capability data: a mock
 * registers a surface profile whose affordances, limits and native mode are
 * derived from the requested capabilities, so capability-gated renderers and
 * senders behave for the mock exactly as for any real channel that declares
 * the same capabilities.
 *
 * Usage:
 *   const channel = createMockCapabilityChannel({ supportsInlineButtons: true, supportsStreaming: true });
 *   // -> channel.id resolves to a profile with inline_keyboard native mode
 *   const textOnly = createMockTextOnlyChannel({ maxMessageLength: 1800 });
 *   // -> fail-closed plain rendering with the declared transport ceiling
 */

import { registerSurfaceProfile } from '../../../../../src/domain/surface/application/surface-affordance/index.js';
import type { ChannelCapabilities } from '../../../../../src/domain/channels/domain/contracts/ChannelCapabilities.js';
import { DEFAULT_CHANNEL_CAPABILITIES } from '../../../../../src/domain/channels/domain/contracts/ChannelCapabilities.js';

export interface MockCapabilityChannel {
  readonly id: string;
  readonly capabilities: Readonly<ChannelCapabilities>;
  register<T extends (id: string) => unknown>(suiteFactory: T): ReturnType<T>;
}

let mockSequence = 0;

function baseCapabilities(overrides: Partial<ChannelCapabilities>): Readonly<ChannelCapabilities> {
  return Object.freeze({ ...DEFAULT_CHANNEL_CAPABILITIES, ...overrides });
}

/** A channel fabricated from declared capabilities (capability-first, zero platform names). */
export function createMockCapabilityChannel(
  overrides: Partial<ChannelCapabilities> = {},
  options: { id?: string; label?: string } = {},
): MockCapabilityChannel {
  const capabilities = baseCapabilities(overrides);
  const id = options.id ?? `mock-capability-channel-${++mockSequence}`;
  const label = options.label ?? 'Mock capability channel';
  registerSurfaceProfile({
    id,
    channel: 'plain',
    label,
    preset: 'chat-interactive',
    overrides: {
      renderTarget: 'plain',
      nativeMode: capabilities.supportsInlineButtons
        ? 'inline_keyboard'
        : 'structured_text_fallback',
      affordances: {
        ...(capabilities.supportsInlineButtons ? { inline_buttons: true, button_rows: true } : {}),
        ...(capabilities.supportsCustomKeyboards ? { select_menu: true, modal_form: true } : {}),
        ...(capabilities.supportsRichMarkdown ? { safe_markdown: true } : {}),
        ...(capabilities.supportsThreading ? { thread_binding: true } : {}),
        ...(capabilities.supportsReactions ? { reactions: true } : {}),
        ...(capabilities.supportsStreaming ? { progress_live_edit: true } : {}),
        ...(capabilities.supportsAudioVoiceOutput ? { voice_reply: true } : {}),
        ...(capabilities.supportsEphemeralMessages ? { ephemeral_notice: true } : {}),
      },
      limits: {
        maxTextLength: capabilities.maxMessageLength,
      },
    },
  });
  return Object.freeze({
    id,
    capabilities,
    register<T extends (id: string) => unknown>(suiteFactory: T): ReturnType<T> {
      return suiteFactory(id) as ReturnType<T>;
    },
  });
}

/**
 * A fail-closed text-only channel: every capability flag false and only the
 * transport ceiling declared. Renderers must degrade to plain numbered-text
 * output for this channel regardless of which real platform it emulates.
 */
export function createMockTextOnlyChannel(
  overrides: { maxMessageLength?: number } = {},
  options: { id?: string; label?: string } = {},
): MockCapabilityChannel {
  return createMockCapabilityChannel(
    { maxMessageLength: overrides.maxMessageLength ?? 2000 },
    { id: options.id ?? `mock-text-only-channel-${++mockSequence}`, label: options.label ?? 'Mock text-only channel' },
  );
}
