/**
 * Twilio setup guidance — the operator-facing recipe the doctor and the
 * setup flows render, declared in the registry's own contract (no casts):
 * three required environment variables plus the optional public host for
 * the media stream behind proxies.
 */

import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';
import { readTwilioEnvironment } from './twilioEnvironmentConfig.js';

export const twilioSetupGuidance: ChannelSetupGuidance = {
  channelId: 'twilio',
  envVars: [
    {
      key: 'TWILIO_ACCOUNT_SID',
      inputField: 'accountSid',
    },
    {
      key: 'TWILIO_AUTH_TOKEN',
      inputField: 'authToken',
    },
    {
      key: 'TWILIO_PHONE_NUMBER',
      inputField: 'phoneNumber',
    },
    {
      key: 'TWILIO_MEDIA_STREAM_PUBLIC_HOST',
      inputField: 'mediaStreamPublicHost',
    },
  ],
  applySummary: {
    '*': 'Twilio voice webhook configured; inbound calls bridge into the duplex voice engine.',
  },
  nextSteps: {
    '*': [
      'Point a Twilio number voice webhook at <public host>/api/webhooks/twilio/voice.',
      'Admit caller numbers through the channel policy (allowlist) — a phone call is a governed session.',
      'Run /channels doctor twilio to verify the wiring.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Twilio is configured; inbound calls are governed duplex sessions.',
      fallback: 'Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER, then point the voice webhook at this runtime.',
    },
  },
  isRuntimeReady: () => readTwilioEnvironment() !== null,
};
