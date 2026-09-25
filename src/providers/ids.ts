export const GEMINI_PROVIDER_ID = 'gemini';

export const GEMINI_DISPLAY_NAME = 'Gemini';

export const OPENAI_PROVIDER_ID = 'openai';

export const VOICE_TTS_BACKENDS = ['local', 'azure', 'elevenlabs', 'mlx', 'gemini'] as const;

export type VoiceTtsBackend = (typeof VOICE_TTS_BACKENDS)[number];

export const VOICE_STT_BACKENDS = ['whisper', 'azure', 'deepgram', 'gemini', 'local'] as const;

export type VoiceSttBackend = (typeof VOICE_STT_BACKENDS)[number];
