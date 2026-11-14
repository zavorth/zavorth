/** Voice backend catalog data (id <-> env conventions). Data, not behavior. */

import { PROVIDER_IDS } from '../../../../../providers/catalog/ProviderIdentifiers.js';


export type VoiceBackendEntry = {
  id: string;
  env: string;
  kind: 'local-cli' | 'network-provider' | 'local-or-network-endpoint';
};

export const VOICE_BACKENDS: readonly VoiceBackendEntry[] = [
  { id: 'edge', env: 'msedge-tts (bundled dependency)', kind: 'local-cli' },
  { id: 'elevenlabs', env: 'ELEVENLABS_API_KEY', kind: 'network-provider' },
  { id: 'minimax', env: 'MINIMAX_API_KEY', kind: 'network-provider' },
  { id: 'neutts', env: 'ZAVORTH_NEUTTS_ENDPOINT', kind: 'local-or-network-endpoint' },
  { id: PROVIDER_IDS.gemini, env: 'GEMINI_API_KEY', kind: 'network-provider' },
];

export const GEMINI_BACKEND_ID = PROVIDER_IDS.gemini;
