/**
 * Built-in STT Provider Configurations - Stub
 * 
 * This is a minimal stub for the built-in STT provider configurations.
 */

export interface SttProviderConfig {
  id: string;
  name: string;
  adapter: string;
  config: Record<string, unknown>;
}

export const builtinSttProviderConfigs: SttProviderConfig[] = [
  {
    id: 'whisper',
    name: 'OpenAI Whisper',
    adapter: 'whisper',
    transport: 'http',
    config: { model: 'whisper-1', transcribeUrl: 'https://api.openai.com/v1/audio/transcriptions' },
  },
  {
    id: 'deepgram',
    name: 'Deepgram Nova',
    adapter: 'deepgram',
    transport: 'http',
    config: { model: 'nova-2', transcribeUrl: 'https://api.deepgram.com/v1/listen' },
  },
  {
    id: 'assemblyai',
    name: 'AssemblyAI',
    adapter: 'assemblyai',
    transport: 'http',
    config: { model: 'best', transcribeUrl: 'https://api.assemblyai.com/v2/transcript' },
  },
];

export function getBuiltinSttProviderConfig(id: string): SttProviderConfig | undefined {
  return builtinSttProviderConfigs.find(c => c.id === id);
}