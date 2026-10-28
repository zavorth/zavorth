import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const TWILIO_LABEL = 'Twilio';

/**
 * The Twilio surface declaration: a public voice channel. Speech in, speech
 * out — every utterance a governed task source; replies are spoken on the
 * live call, so the profile is text-honest with the voice affordance.
 */
export const TWILIO_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'twilio',
  nativeMode: 'structured_text_fallback',
  affordances: {
    voice_reply: true,
    first_class_task_source: true,
    compact_presentation: { maxTextLength: 4096 },
  },
  metadata: {
    identityHints: { linkedBy: 'twilio-voice-webhook', verificationMethod: 'x-twilio-signature' },
    dispatchLinkedBy: 'twilio-voice-webhook',
    dispatchVerificationMethod: 'caller-number-allowlist',
  },
};
